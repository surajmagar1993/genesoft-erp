"use server"

import { revalidatePath } from "next/cache"
import type { SerialStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { isUuid } from "@/lib/utils"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { parseSerialList } from "@/lib/serial-list"
import { cleanSerial, newSerialProblems, SERIAL_STATUS_LABEL } from "@/lib/serials"
import { addSerials, changeSerials, commitSerialStock, lockItem, moveSerials, removeSerial, SerialError, takenSerials } from "@/lib/serial-stock"

/**
 * Serial numbers of an item (SERIAL_ITEMS_PLAN.md Steps 1–2): an item is used by Sales (Items) and
 * Inventory, so either module's access works; seeing needs View, changing stock Edit, removing a serial
 * Full. Stock changes go through src/lib/serial-stock.ts, which keeps the item's stock equal to its
 * serials on hand.
 */
const MODULES = ["sales", "inventory"] as const

export interface ItemSerial {
    id: string
    serialNumber: string
    status: SerialStatus
    statusLabel: string
    warehouseId: string | null
    warehouseName: string | null
    notes: string | null
    /** Rental unit made from it (asset code), when there is one */
    rentalUnit: string | null
    createdAt: string
}

export interface ItemSerials {
    tracksSerials: boolean
    /** Stock today and where it is, for switching tracking on (serials needed per warehouse) */
    stock: { total: number; warehouses: { id: string; name: string; quantity: number }[] }
    /** The old one-serial-per-item field, offered when switching on */
    legacySerial: string | null
    serials: ItemSerial[]
    warehouses: { id: string; name: string }[]
}

async function who(): Promise<string> {
    return (await getCurrentUser())?.email || "Staff"
}

function refresh(productId: string) {
    revalidatePath(`/sales/products/${productId}`)
    revalidatePath("/sales/products")
    revalidatePath("/inventory")
}

function checkId(id: string, what = "Item") {
    if (!isUuid(id)) throw new SerialError(`${what} not found`)
}

function ids(list: string[]): string[] {
    if (!Array.isArray(list) || list.length > 500 || !list.every((x) => typeof x === "string" && isUuid(x))) throw new SerialError("Choose between 1 and 500 serial numbers")
    return [...new Set(list)]
}

function text(v: unknown, max: number): string {
    return typeof v === "string" ? v.trim().slice(0, max) : ""
}

export async function getItemSerials(productId: string): Promise<ItemSerials | null> {
    if (!isUuid(productId)) return null
    const tenantId = await getTenantId([...MODULES])
    const item = await prisma.product.findFirst({ where: { id: productId, tenantId }, select: { tracksSerials: true, serialNo: true, stockQty: true } })
    if (!item) return null
    const [rows, stock, warehouses, units] = await Promise.all([
        prisma.productSerial.findMany({ where: { tenantId, productId }, include: { warehouse: { select: { name: true } } }, orderBy: [{ status: "asc" }, { serialNumber: "asc" }] }),
        prisma.warehouseStock.findMany({ where: { tenantId, productId, quantity: { not: 0 } }, include: { warehouse: { select: { name: true } } } }),
        prisma.warehouse.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] }),
        prisma.rentalAsset.findMany({ where: { tenantId, productId, serialNumber: { not: null } }, select: { assetCode: true, serialNumber: true } }),
    ])
    const unitOf = new Map(units.map((u) => [u.serialNumber!.toLowerCase(), u.assetCode]))
    return {
        tracksSerials: item.tracksSerials,
        stock: { total: Number(item.stockQty), warehouses: stock.map((s) => ({ id: s.warehouseId, name: s.warehouse.name, quantity: Number(s.quantity) })) },
        legacySerial: item.serialNo,
        serials: rows.map((r) => ({
            id: r.id, serialNumber: r.serialNumber, status: r.status, statusLabel: SERIAL_STATUS_LABEL[r.status],
            warehouseId: r.warehouseId, warehouseName: r.warehouse?.name ?? null, notes: r.notes,
            rentalUnit: unitOf.get(r.serialNumber.toLowerCase()) ?? null, createdAt: r.createdAt.toISOString(),
        })),
        warehouses,
    }
}

/**
 * Turns serial tracking on. An item with stock needs a serial for every unit it holds: per warehouse at
 * least as many as that warehouse has, and in all exactly the item's stock (units not in any warehouse
 * yet go to a warehouse chosen here). Stock stays the same; from now on it is the count of serials.
 */
async function _startSerialTracking(productId: string, entries: { warehouseId: string; serials: string }[]) {
    checkId(productId)
    const tenantId = await getTenantWriterId([...MODULES])
    const performedBy = await who()
    const result = await prisma.$transaction(async (tx) => {
        const item = await lockItem(tx, tenantId, productId)
        if (item.type !== "PRODUCT") throw new SerialError("Only goods have serial numbers; services aren't kept in stock")
        if (item.tracksSerials) throw new SerialError(`${item.name} already tracks serial numbers`)
        const [product, stock] = await Promise.all([
            tx.product.findFirstOrThrow({ where: { id: productId, tenantId }, select: { stockQty: true } }),
            tx.warehouseStock.findMany({ where: { tenantId, productId }, select: { warehouseId: true, quantity: true } }),
        ])
        const total = Number(product.stockQty)
        if (!Number.isInteger(total) || total < 0) throw new SerialError(`${item.name} has ${total} in stock; correct it to a whole number of units first`)
        const lists = (Array.isArray(entries) ? entries : []).map((e) => ({ warehouseId: String(e.warehouseId), serials: parseSerialList(String(e.serials ?? "")).serials.map(cleanSerial) })).filter((e) => e.serials.length)
        const entered = lists.reduce((n, e) => n + e.serials.length, 0)
        if (entered !== total) throw new SerialError(`${item.name} has ${total} in stock: enter ${total} serial number${total === 1 ? "" : "s"} (${entered} entered)`)
        for (const s of stock) {
            const n = lists.find((e) => e.warehouseId === s.warehouseId)?.serials.length ?? 0
            if (n < Number(s.quantity)) throw new SerialError(`A warehouse holds ${Number(s.quantity)} of ${item.name}; enter at least that many serial numbers for it`)
        }
        const all = lists.flatMap((e) => e.serials)
        if (all.length) {
            const owned = await tx.warehouse.count({ where: { tenantId, id: { in: lists.map((e) => e.warehouseId) } } })
            if (owned !== new Set(lists.map((e) => e.warehouseId)).size) throw new SerialError("Warehouse not found")
            const problems = newSerialProblems(all, await takenSerials(tx, tenantId, productId, all))
            if (problems.length) throw new SerialError(problems.slice(0, 5).join(". "))
            await tx.productSerial.createMany({ data: lists.flatMap((e) => e.serials.map((serialNumber) => ({ tenantId, productId, warehouseId: e.warehouseId, serialNumber, status: "AVAILABLE" as const }))) })
        }
        await tx.product.update({ where: { id: productId }, data: { tracksSerials: true, serialNo: null } })
        await commitSerialStock(tx, tenantId, productId, { reason: "Serial numbers recorded for stock on hand", performedBy })
        return { name: item.name, count: all.length }
    })
    await logTenantAudit(tenantId, "ITEM_SERIALS_ON", { target: { type: "product", id: productId }, metadata: { serials: result.count } })
    refresh(productId)
    return result
}

/** Turns tracking off: only while the item has no serials recorded */
async function _stopSerialTracking(productId: string) {
    checkId(productId)
    const tenantId = await getTenantManagerId([...MODULES])
    await prisma.$transaction(async (tx) => {
        const item = await lockItem(tx, tenantId, productId)
        if (!item.tracksSerials) return
        if (await tx.productSerial.count({ where: { tenantId, productId } })) throw new SerialError(`${item.name} has serial numbers recorded, so tracking stays on`)
        await tx.product.update({ where: { id: productId }, data: { tracksSerials: false } })
    })
    await logTenantAudit(tenantId, "ITEM_SERIALS_OFF", { target: { type: "product", id: productId } })
    refresh(productId)
}

/** Stock in: new units by serial (typed, scanned or pasted, one a line or comma separated) */
async function _addItemSerials(productId: string, input: { warehouseId: string; serials: string; reason?: string; reference?: string; notes?: string }) {
    checkId(productId)
    const tenantId = await getTenantWriterId([...MODULES])
    const performedBy = await who()
    const { serials, repeated } = parseSerialList(String(input.serials ?? ""))
    if (repeated.length) throw new SerialError(`Entered twice: ${repeated.slice(0, 5).join(", ")}`)
    const total = await prisma.$transaction((tx) => addSerials(tx, {
        tenantId, productId, warehouseId: String(input.warehouseId), serials,
        reason: text(input.reason, 100) || "Stock in", reference: text(input.reference, 100) || null, notes: text(input.notes, 500) || null, performedBy,
    }))
    refresh(productId)
    return { added: serials.length, stock: total }
}

/** Stock out: chosen units written off (damaged, lost, used); they stay listed as written off */
async function _writeOffSerials(productId: string, serialIds: string[], reason: string) {
    checkId(productId)
    const tenantId = await getTenantWriterId([...MODULES])
    const why = text(reason, 100)
    if (!why) throw new SerialError("Say why the units are leaving stock")
    const performedBy = await who()
    const r = await prisma.$transaction((tx) => changeSerials(tx, { tenantId, productId, serialIds: ids(serialIds), event: "WRITE_OFF", reason: `Written off (${why})`, performedBy, outType: "DAMAGE", set: { notes: why } }))
    await logTenantAudit(tenantId, "ITEM_SERIALS_WRITTEN_OFF", { target: { type: "product", id: productId }, metadata: { serials: r.serials, reason: why } })
    refresh(productId)
    return { stock: r.total }
}

/** Written-off units back in stock (repaired, found), into a warehouse */
async function _restoreSerials(productId: string, serialIds: string[], warehouseId: string) {
    checkId(productId)
    checkId(warehouseId, "Warehouse")
    const tenantId = await getTenantWriterId([...MODULES])
    const performedBy = await who()
    const r = await prisma.$transaction(async (tx) => {
        if (!(await tx.warehouse.count({ where: { id: warehouseId, tenantId } }))) throw new SerialError("Warehouse not found")
        return changeSerials(tx, { tenantId, productId, serialIds: ids(serialIds), event: "RESTORE", reason: "Back in stock", performedBy, set: { warehouseId, notes: null } })
    })
    refresh(productId)
    return { stock: r.total }
}

/** Sent for repair or back from repair: still the business's stock either way */
async function _setSerialsMaintenance(productId: string, serialIds: string[], inMaintenance: boolean) {
    checkId(productId)
    const tenantId = await getTenantWriterId([...MODULES])
    const performedBy = await who()
    await prisma.$transaction((tx) => changeSerials(tx, { tenantId, productId, serialIds: ids(serialIds), event: inMaintenance ? "MAINTENANCE" : "BACK_FROM_MAINTENANCE", reason: inMaintenance ? "Sent for maintenance" : "Back from maintenance", performedBy }))
    refresh(productId)
}

async function _transferSerials(productId: string, serialIds: string[], toWarehouseId: string) {
    checkId(productId)
    checkId(toWarehouseId, "Warehouse")
    const tenantId = await getTenantWriterId([...MODULES])
    const performedBy = await who()
    await prisma.$transaction((tx) => moveSerials(tx, { tenantId, productId, serialIds: ids(serialIds), toWarehouseId, reason: "Moved between warehouses", performedBy }))
    refresh(productId)
}

/** A serial typed by mistake (never used) is removed and stock goes down by one */
async function _deleteItemSerial(productId: string, serialId: string) {
    checkId(productId)
    checkId(serialId, "Serial number")
    const tenantId = await getTenantManagerId([...MODULES])
    const performedBy = await who()
    const total = await prisma.$transaction((tx) => removeSerial(tx, { tenantId, productId, serialId, performedBy }))
    await logTenantAudit(tenantId, "ITEM_SERIAL_REMOVED", { target: { type: "product", id: productId }, metadata: { serialId } })
    refresh(productId)
    return { stock: total }
}

/**
 * A service starts being kept in stock (Step 3): stock only moves for goods, so it becomes goods with
 * no stock, ready for Adjust stock. Nothing else about it changes.
 */
async function _keepStockOf(productId: string) {
    checkId(productId)
    const tenantId = await getTenantWriterId([...MODULES])
    const { count } = await prisma.product.updateMany({ where: { id: productId, tenantId, type: "SERVICE" }, data: { type: "PRODUCT", stockQty: 0 } })
    if (count === 0) throw new SerialError("Item not found, or it is already kept in stock")
    refresh(productId)
}

export async function keepStockOf(...a: Parameters<typeof _keepStockOf>) { return safeAction(() => _keepStockOf(...a)) }
export async function startSerialTracking(...a: Parameters<typeof _startSerialTracking>) { return safeAction(() => _startSerialTracking(...a)) }
export async function stopSerialTracking(...a: Parameters<typeof _stopSerialTracking>) { return safeAction(() => _stopSerialTracking(...a)) }
export async function addItemSerials(...a: Parameters<typeof _addItemSerials>) { return safeAction(() => _addItemSerials(...a)) }
export async function writeOffSerials(...a: Parameters<typeof _writeOffSerials>) { return safeAction(() => _writeOffSerials(...a)) }
export async function restoreSerials(...a: Parameters<typeof _restoreSerials>) { return safeAction(() => _restoreSerials(...a)) }
export async function setSerialsMaintenance(...a: Parameters<typeof _setSerialsMaintenance>) { return safeAction(() => _setSerialsMaintenance(...a)) }
export async function transferSerials(...a: Parameters<typeof _transferSerials>) { return safeAction(() => _transferSerials(...a)) }
export async function deleteItemSerial(...a: Parameters<typeof _deleteItemSerial>) { return safeAction(() => _deleteItemSerial(...a)) }
