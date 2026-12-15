"use server"

import { assertPlanFeature } from "@/lib/plan-limits"
import { nextSequence } from "@/lib/sequence"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { revalidatePath } from "next/cache"
import { safeAction } from "@/lib/safe-action"
import { parseSerialList } from "@/lib/serial-list"
import { AssetCondition, RentalAssetStatus, type Prisma } from "@prisma/client"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "sales" as const

export interface RentalAssetRecord {
    id: string
    tenantId: string
    assetCode: string
    name: string
    category: string
    serialNumber: string | null
    dailyRate: number
    weeklyRate: number | null
    monthlyRate: number | null
    securityDeposit: number
    condition: AssetCondition
    status: RentalAssetStatus
    warehouseId: string | null
    warehouseName: string | null
    /** The inventory item it was made from, if any */
    productId: string | null
    productName: string | null
    description: string | null
    specifications: Record<string, unknown> | null
    createdAt: Date
    updatedAt: Date
}

export interface RentalOverviewData {
    stats: {
        totalAssets: number
        availableAssets: number
        rentedAssets: number
        maintenanceAssets: number
        availabilityRate: number
    }
    assets: RentalAssetRecord[]
    availableWarehouses: Array<{ id: string; name: string; code: string }>
    /** Active goods from Items, to make rental assets from */
    availableProducts: Array<{ id: string; name: string; sku: string | null; category: string | null; description: string | null }>
}
export interface CreateRentalAssetInput {
    name: string
    category: string
    assetCode?: string
    serialNumber?: string
    dailyRate: number
    weeklyRate?: number
    monthlyRate?: number
    securityDeposit?: number
    condition?: AssetCondition
    status?: RentalAssetStatus
    warehouseId?: string
    /** Inventory item the asset is made from */
    productId?: string
    description?: string
}

export interface UpdateRentalAssetInput {
    name?: string
    category?: string
    serialNumber?: string
    dailyRate?: number
    weeklyRate?: number
    monthlyRate?: number
    securityDeposit?: number
    condition?: AssetCondition
    status?: RentalAssetStatus
    warehouseId?: string
    description?: string
}

/** The rental units register (fleet) with its counts */
export async function getRentalOverview(): Promise<RentalOverviewData> {
    const tenantId = await getTenantId(MODULE)

    // Fetch assets
    const rawAssets = await prisma.rentalAsset.findMany({
        where: { tenantId },
        include: {
            warehouse: {
                select: { id: true, name: true, code: true }
            },
            product: { select: { name: true } },
        },
        orderBy: { assetCode: "asc" }
    })

    const assets: RentalAssetRecord[] = (rawAssets).map((a) => ({
        id: a.id,
        tenantId: a.tenantId,
        assetCode: a.assetCode,
        name: a.name,
        category: a.category,
        serialNumber: a.serialNumber,
        dailyRate: Number(a.dailyRate),
        weeklyRate: a.weeklyRate ? Number(a.weeklyRate) : null,
        monthlyRate: a.monthlyRate ? Number(a.monthlyRate) : null,
        securityDeposit: Number(a.securityDeposit),
        condition: a.condition,
        status: a.status,
        warehouseId: a.warehouseId,
        warehouseName: a.warehouse ? `${a.warehouse.name} (${a.warehouse.code})` : null,
        productId: a.productId,
        productName: a.product?.name ?? null,
        description: a.description,
        specifications: a.specifications as Record<string, unknown> | null,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
    }))

    const rawWarehouses = await prisma.warehouse.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" }
    })
    const availableWarehouses = (rawWarehouses).map((w) => ({
        id: w.id,
        name: w.name,
        code: w.code
    }))

    // shortcut: first 500 goods by name; add a search box if a business has more
    const availableProducts = await prisma.product.findMany({
        where: { tenantId, isActive: true, type: "PRODUCT" },
        select: { id: true, name: true, sku: true, category: true, description: true },
        orderBy: { name: "asc" },
        take: 500,
    })

    const totalAssets = assets.length
    const availableAssets = assets.filter(a => a.status === RentalAssetStatus.AVAILABLE).length
    return {
        stats: {
            totalAssets,
            availableAssets,
            rentedAssets: assets.filter(a => a.status === RentalAssetStatus.RENTED).length,
            maintenanceAssets: assets.filter(a => a.status === RentalAssetStatus.MAINTENANCE).length,
            availabilityRate: totalAssets > 0 ? Math.round((availableAssets / totalAssets) * 100) : 0,
        },
        assets,
        availableWarehouses,
        availableProducts,
    }
}

/**
 * Register a new rental asset.
 */
async function _createRentalAsset(input: CreateRentalAssetInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    await assertTenantRefs(tenantId, { warehouse: input.warehouseId, product: input.productId })
    if (!tenantId) throw new Error("Unauthorized tenant context")

    if (!input.name.trim() || !input.category.trim()) {
        throw new Error("Asset name and category are required")
    }
    const fromItem = input.productId ? await prisma.product.findFirst({ where: { id: input.productId, tenantId, type: "PRODUCT", isActive: true }, select: { id: true, name: true, tracksSerials: true } }) : null
    if (input.productId && !fromItem) throw new Error("Choose an active stock item (not a service)")
    if (fromItem?.tracksSerials) await assertItemSerialsInStock(prisma, tenantId, fromItem, input.serialNumber?.trim() ? [input.serialNumber.trim()] : [])
    // A unit goes out only through a rental invoice: one made "Rented" here would have no hire and could never come back
    if (input.status === RentalAssetStatus.RENTED) throw new Error("A new unit can't start as Rented. Rent it on a rental invoice.")

    await assertSerialFree(tenantId, input.serialNumber)

    // Generate asset code if not supplied
    let assetCode = input.assetCode?.trim()
    if (!assetCode) {
        assetCode = await nextSequence(prisma, "rentalAsset", tenantId, `AST-`, 3)
    }

    const newAsset = await prisma.rentalAsset.create({
        data: {
            tenantId,
            assetCode,
            name: input.name.trim(),
            category: input.category.trim(),
            serialNumber: input.serialNumber?.trim() || null,
            dailyRate: input.dailyRate,
            weeklyRate: input.weeklyRate || null,
            monthlyRate: input.monthlyRate || null,
            securityDeposit: input.securityDeposit || 0,
            condition: input.condition || AssetCondition.EXCELLENT,
            status: input.status || RentalAssetStatus.AVAILABLE,
            warehouseId: input.warehouseId || null,
            productId: input.productId || null,
            description: input.description?.trim() || null,
        }
    })

    revalidatePath("/sales/rental")
    return newAsset
}

const MAX_BULK_UNITS = 500

/** Items rental units can be made from in bulk, with how many more units each can take (one unit = one piece in stock; rented units have left stock) */
async function _getBulkUnitItems() {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    const [items, held] = await Promise.all([
        prisma.product.findMany({ where: { tenantId, type: "PRODUCT", isActive: true, OR: [{ serialNo: null }, { serialNo: "" }] }, select: { id: true, name: true, category: true, description: true, stockQty: true }, orderBy: { name: "asc" } }),
        prisma.rentalAsset.groupBy({ by: ["productId"], where: { tenantId, productId: { not: null }, status: { notIn: ["RETIRED", "RENTED"] } }, _count: { _all: true } }),
    ])
    const heldOf = new Map(held.map((h) => [h.productId, h._count._all]))
    return items.map((i) => ({ id: i.id, name: i.name, category: i.category, description: i.description, room: Math.max(0, Math.floor(Number(i.stockQty)) - (heldOf.get(i.id) ?? 0)) }))
}

export interface BulkUnitsInput {
    /** The inventory item the units are pieces of; empty for units not kept in inventory */
    productId?: string | null
    name: string
    category: string
    dailyRate: number
    description?: string | null
    /** Serial numbers, one a line (or comma separated) */
    serials: string
}

/**
 * Add units in bulk (Rental fleet): one unit per serial number, in one go. Units of an inventory
 * item in stock (not rented, not retired) can't outnumber its pieces in stock, and an
 * item that carries its own serial number is one piece, so it isn't offered.
 */
async function _createRentalUnitsBulk(input: BulkUnitsInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    const productId = input.productId || null
    await assertTenantRefs(tenantId, { product: productId })
    const name = String(input.name ?? "").trim().slice(0, 200)
    const category = String(input.category ?? "").trim().slice(0, 100)
    if (!name || !category) throw new Error("Enter the unit name and category")
    const dailyRate = Number(input.dailyRate)
    if (!Number.isFinite(dailyRate) || dailyRate < 0) throw new Error("Enter a daily rate of 0 or more")
    const { serials, repeated } = parseSerialList(String(input.serials ?? ""))
    if (repeated.length) throw new Error(`Listed twice: ${repeated.slice(0, 5).join(", ")}${repeated.length > 5 ? "…" : ""}`)
    if (!serials.length) throw new Error("Enter at least one serial number")
    if (serials.length > MAX_BULK_UNITS) throw new Error(`At most ${MAX_BULK_UNITS} units at a time`)
    if (serials.some((s) => s.length > 100)) throw new Error("A serial number is longer than 100 characters")

    const created = await prisma.$transaction(async (tx) => {
        if (productId) {
            const item = await tx.product.findFirst({ where: { id: productId, tenantId, type: "PRODUCT", isActive: true }, select: { id: true, name: true, stockQty: true, serialNo: true, tracksSerials: true } })
            if (!item) throw new Error("Choose an active stock item (not a service)")
            if (item.serialNo?.trim()) throw new Error("This item carries its own serial number: it is one piece, not a batch")
            if (item.tracksSerials) await assertItemSerialsInStock(tx, tenantId, item, serials)
            const held = await tx.rentalAsset.count({ where: { tenantId, productId, status: { notIn: ["RETIRED", "RENTED"] } } })
            const room = Math.floor(Number(item.stockQty)) - held
            if (serials.length > room) throw new Error(`This item has room for ${Math.max(0, room)} more unit${room === 1 ? "" : "s"} (one unit for each piece in stock)`)
        }
        const taken = await tx.rentalAsset.findMany({ where: { tenantId, serialNumber: { in: serials, mode: "insensitive" } }, select: { serialNumber: true, assetCode: true }, take: 5 })
        if (taken.length) throw new Error(`Already on a unit: ${taken.map((t) => `${t.serialNumber} (${t.assetCode})`).join(", ")}`)
        // A serial recorded on an inventory item or in Batch & serial belongs to that item's piece, not a new unit
        const [onItem, inBatch] = await Promise.all([
            tx.product.findFirst({ where: { tenantId, serialNo: { in: serials, mode: "insensitive" } }, select: { serialNo: true, name: true } }),
            tx.productSerial.findFirst({ where: { tenantId, serialNumber: { in: serials, mode: "insensitive" } }, select: { serialNumber: true, product: { select: { id: true, name: true } } }, ...(productId ? { where: { tenantId, productId: { not: productId }, serialNumber: { in: serials, mode: "insensitive" } } } : {}) }),
        ])
        if (onItem) throw new Error(`${onItem.serialNo} is the serial number of ${onItem.name} in inventory`)
        if (inBatch && inBatch.product.id !== productId) throw new Error(`${inBatch.serialNumber} is the serial number of ${inBatch.product.name} in inventory`)
        const codes: string[] = []
        for (const serialNumber of serials) {
            const u = await tx.rentalAsset.create({
                data: { tenantId, assetCode: await nextSequence(tx, "rentalAsset", tenantId, "AST-", 3), name, category, serialNumber, dailyRate, productId, description: input.description?.trim().slice(0, 1000) || null },
                select: { assetCode: true },
            })
            codes.push(u.assetCode)
        }
        return codes
    }, { timeout: 60_000, maxWait: 15_000 })

    revalidatePath("/sales/rental")
    return { count: created.length, first: created[0], last: created.at(-1)! }
}

export async function getBulkUnitItems() {
    return safeAction(() => _getBulkUnitItems())
}
export async function createRentalUnitsBulk(...args: Parameters<typeof _createRentalUnitsBulk>) {
    return safeAction(() => _createRentalUnitsBulk(...args))
}

/**
 * A rental unit of an item with serial numbers is one of its serials in stock (SERIAL_ITEMS_PLAN.md
 * Step 6): each serial must be recorded for the item and in stock, never typed freely.
 */
async function assertItemSerialsInStock(db: Prisma.TransactionClient | typeof prisma, tenantId: string, item: { id: string; name: string }, serials: string[]) {
    if (serials.length === 0) throw new Error(`${item.name} tracks serial numbers: enter the unit's serial number`)
    const found = await db.productSerial.findMany({ where: { tenantId, productId: item.id, status: { in: ["AVAILABLE", "RETURNED"] }, serialNumber: { in: serials, mode: "insensitive" } }, select: { serialNumber: true } })
    const have = new Set(found.map((f) => f.serialNumber.toLowerCase()))
    const missing = serials.filter((x) => !have.has(x.toLowerCase()))
    if (missing.length) throw new Error(`Not in ${item.name}'s stock: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? "…" : ""}. Stock them in on the item's page first.`)
}

/** A serial number belongs to one unit of the business (unique in the database too): say which unit has it */
async function assertSerialFree(tenantId: string, serial: string | null | undefined, exceptId?: string) {
    const s = serial?.trim()
    if (!s) return
    const taken = await prisma.rentalAsset.findFirst({ where: { tenantId, serialNumber: { equals: s, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { assetCode: true } })
    if (taken) throw new Error(`Serial number ${s} is already on ${taken.assetCode}`)
}

/**
 * Update an existing rental asset.
 */
async function _updateRentalAsset(id: string, input: UpdateRentalAssetInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertTenantRefs(tenantId, { warehouse: input.warehouseId })
    if (!tenantId) throw new Error("Unauthorized tenant context")
    if (input.serialNumber !== undefined) await assertSerialFree(tenantId, input.serialNumber, id)
    if (input.status !== undefined) {
        // Out and back only through a rental invoice, so stock and hires stay right
        const current = await prisma.rentalAsset.findFirst({ where: { id, tenantId }, select: { status: true } })
        if (current && current.status !== input.status && (current.status === RentalAssetStatus.RENTED || input.status === RentalAssetStatus.RENTED)) {
            throw new Error("A unit goes out and comes back through its rental, not by changing its status here")
        }
    }

    const updated = await prisma.rentalAsset.update({
        where: { id, tenantId },
        data: {
            ...(input.name !== undefined && { name: input.name.trim() }),
            ...(input.category !== undefined && { category: input.category.trim() }),
            ...(input.serialNumber !== undefined && { serialNumber: input.serialNumber.trim() || null }),
            ...(input.dailyRate !== undefined && { dailyRate: input.dailyRate }),
            ...(input.weeklyRate !== undefined && { weeklyRate: input.weeklyRate || null }),
            ...(input.monthlyRate !== undefined && { monthlyRate: input.monthlyRate || null }),
            ...(input.securityDeposit !== undefined && { securityDeposit: input.securityDeposit }),
            ...(input.condition !== undefined && { condition: input.condition }),
            ...(input.status !== undefined && { status: input.status }),
            ...(input.warehouseId !== undefined && { warehouseId: input.warehouseId || null }),
            ...(input.description !== undefined && { description: input.description.trim() || null }),
        }
    })

    revalidatePath("/sales/rental")
    return updated
}

/**
 * Delete a unit (not while out on rent, nor once on a rental invoice).
 */
async function _deleteRentalAsset(id: string) {
    const tenantId = await getTenantManagerId(MODULE)
    if (!tenantId) throw new Error("Unauthorized tenant context")

    const asset = await prisma.rentalAsset.findUnique({ where: { id, tenantId }, select: { status: true } })
    if (!asset) throw new Error("Asset not found")
    if (asset.status === RentalAssetStatus.RENTED) throw new Error("This unit is out on rent, so it can't be deleted")

    // Rental invoices keep the units they rented (their serials stay on the invoice): retire it instead
    if ((await prisma.invoiceLineUnit.count({ where: { tenantId, assetId: id } })) || (await prisma.rentalHire.count({ where: { tenantId, assetId: id } }))) {
        throw new Error("This unit is on rental invoices, so it can't be deleted. Set its status to Retired instead.")
    }

    await prisma.rentalAsset.delete({
        where: { id, tenantId }
    })

    revalidatePath("/sales/rental")
    return { success: true }
}

/* Exported as ActionResult (safeAction): the screen shows the real message; the client calls unwrap() */
export async function createRentalAsset(...args: Parameters<typeof _createRentalAsset>) {
    return safeAction(() => _createRentalAsset(...args))
}
export async function updateRentalAsset(...args: Parameters<typeof _updateRentalAsset>) {
    return safeAction(() => _updateRentalAsset(...args))
}
export async function deleteRentalAsset(...args: Parameters<typeof _deleteRentalAsset>) {
    return safeAction(() => _deleteRentalAsset(...args))
}
