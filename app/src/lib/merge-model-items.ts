import type { Prisma, SerialStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { commitSerialStock } from "@/lib/serial-stock"
import { serialKey } from "@/lib/serials"

/**
 * Merges items that are units of one model into one item with serial numbers (SERIAL_ITEMS_PLAN.md
 * Step 7): businesses used to add a laptop model once per serial number. The oldest item of each model
 * stays; every item's serial becomes one of its serials, everything that pointed to the others (invoice,
 * bill and order lines, rental units, stock movements, price lists…) points to it, and the others are
 * deleted. Stock is then the count of serials in stock. Run through scripts/merge-model-items.mts.
 */

type Tx = Prisma.TransactionClient

export interface MergeItem {
    id: string
    name: string
    serialNo: string | null
    stockQty: number
    createdAt: Date
    /** The rental unit made from this item, if any (not retired) */
    unitStatus: string | null
    /** Serial numbers of its rental units (not retired) */
    unitSerials: string[]
}

/** Where a merged item's serial stands: from its rental unit, else from its stock */
export function mergedSerialStatus(item: Pick<MergeItem, "stockQty" | "unitStatus">): SerialStatus {
    if (item.unitStatus === "RENTED") return "ALLOCATED"
    if (item.unitStatus === "MAINTENANCE") return "MAINTENANCE"
    if (item.unitStatus === "AVAILABLE" || item.unitStatus === "RESERVED") return "AVAILABLE"
    return item.stockQty >= 1 ? "AVAILABLE" : "SOLD"
}

/** Why a model's items can't be merged, or null: each item must be one unit with its own serial */
export function mergeProblem(items: (Pick<MergeItem, "name" | "serialNo" | "stockQty"> & { unitSerials?: string[] })[]): string | null {
    if (items.length < 2) return "only one item"
    const keys = new Set<string>()
    for (const i of items) {
        const s = i.serialNo?.trim()
        if (!s) return `${i.name} has no serial number${i.stockQty > 0 ? ` and ${i.stockQty} in stock` : ""}`
        if (i.stockQty > 1) return `${i.name} (${s}) has ${i.stockQty} in stock: one serial can't be more than one unit`
        if (keys.has(serialKey(s))) return `serial ${s} is on two items`
        // A rental unit is the item's one piece: another serial on it would have no serial to match
        const odd = (i.unitSerials ?? []).find((u) => serialKey(u) !== serialKey(s))
        if (odd !== undefined) return `${s} has a rental unit with serial ${odd || "(none)"}`
        if ((i.unitSerials ?? []).length > 1) return `${s} has more than one rental unit`
        keys.add(serialKey(s))
    }
    return null
}

export interface ModelGroup {
    modelNo: string
    items: MergeItem[]
    problem: string | null
}

/** Items of one business grouped by model number (two or more goods items, ignoring case) */
export async function modelGroups(db: Tx | typeof prisma, tenantId: string): Promise<ModelGroup[]> {
    const rows = await db.product.findMany({
        where: { tenantId, type: "PRODUCT", tracksSerials: false, modelNo: { not: null } },
        select: { id: true, name: true, modelNo: true, serialNo: true, stockQty: true, createdAt: true, rentalAssets: { where: { status: { not: "RETIRED" } }, select: { status: true, serialNumber: true } } },
        orderBy: { createdAt: "asc" },
    })
    const byModel = new Map<string, { modelNo: string; items: MergeItem[] }>()
    for (const r of rows) {
        const key = r.modelNo!.trim().toLowerCase()
        if (!key) continue
        const g = byModel.get(key) ?? { modelNo: r.modelNo!.trim(), items: [] }
        g.items.push({ id: r.id, name: r.name, serialNo: r.serialNo, stockQty: Number(r.stockQty), createdAt: r.createdAt, unitStatus: r.rentalAssets[0]?.status ?? null, unitSerials: r.rentalAssets.map((u) => u.serialNumber ?? "") })
        byModel.set(key, g)
    }
    return [...byModel.values()].filter((g) => g.items.length > 1).map((g) => ({ ...g, problem: mergeProblem(g.items) }))
}

/** Merges one model's items (see the file comment). Returns the kept item's id and its new stock. */
export async function mergeModelGroup(tx: Tx, tenantId: string, group: ModelGroup): Promise<{ keptId: string; stock: number }> {
    if (group.problem) throw new Error(`${group.modelNo}: ${group.problem}`)
    const [keep, ...rest] = group.items
    const others = rest.map((i) => i.id)
    const ids = group.items.map((i) => i.id)

    // Where each piece is: its warehouse with stock, else its rental unit's, else the business's default
    const [stocks, units, fallback] = await Promise.all([
        tx.warehouseStock.findMany({ where: { tenantId, productId: { in: ids }, quantity: { gt: 0 } }, select: { productId: true, warehouseId: true } }),
        tx.rentalAsset.findMany({ where: { tenantId, productId: { in: ids }, warehouseId: { not: null } }, select: { productId: true, warehouseId: true } }),
        tx.warehouse.findFirst({ where: { tenantId, isActive: true }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], select: { id: true } }),
    ])
    const whereIs = (id: string) => stocks.find((s) => s.productId === id)?.warehouseId ?? units.find((u) => u.productId === id)?.warehouseId ?? fallback?.id ?? null

    // Everything that pointed to the merged items now points to the kept one. Stock rows are rebuilt
    // from the serials below; a price list rule the kept item already has wins.
    await tx.warehouseStock.deleteMany({ where: { tenantId, productId: { in: others } } })
    await tx.$executeRaw`delete from price_list_items d where d.product_id = any(${others}::uuid[])
        and exists (select 1 from price_list_items k where k.product_id = ${keep.id}::uuid and k.price_list_id = d.price_list_id and k.min_quantity = d.min_quantity)`
    const refs = await tx.$queryRaw<{ tbl: string; col: string }[]>`
        select c.conrelid::regclass::text as tbl, a.attname as col
        from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
        where c.contype = 'f' and c.confrelid = 'products'::regclass and c.conrelid <> 'warehouse_stocks'::regclass`
    for (const r of refs) {
        // Names come from the database catalog, not from a user
        await tx.$executeRawUnsafe(`update ${r.tbl} set "${r.col}" = $1::uuid where "${r.col}" = any($2::uuid[])`, keep.id, others)
    }

    await tx.productSerial.createMany({
        data: group.items.map((i) => {
            const status = mergedSerialStatus(i)
            return { tenantId, productId: keep.id, serialNumber: i.serialNo!.trim(), status, warehouseId: whereIs(i.id), notes: status === "SOLD" ? "Not in stock when the items were merged" : null }
        }),
    })
    await tx.product.update({ where: { id: keep.id }, data: { tracksSerials: true, serialNo: null } })
    await tx.product.deleteMany({ where: { tenantId, id: { in: others } } })
    const stock = await commitSerialStock(tx, tenantId, keep.id, { reason: `Items of model ${group.modelNo} merged into one`, performedBy: "Merge" })
    return { keptId: keep.id, stock }
}
