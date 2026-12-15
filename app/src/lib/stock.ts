import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { commitSerialStock, lockItem, SerialError, syncInvoiceSerials, type InvoiceSerialLine } from "@/lib/serial-stock"
import { serialMove } from "@/lib/serials"

type Db = Prisma.TransactionClient | typeof prisma

/** The warehouse sales are taken from: the business's default, else its first active one. */
export async function defaultWarehouseId(db: Db, tenantId: string): Promise<string | null> {
    const w = await db.warehouse.findFirst({
        where: { tenantId, isActive: true },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        select: { id: true },
    })
    return w?.id ?? null
}

/**
 * Takes sold goods out of stock: lowers the product's stock and its stock in
 * the warehouse, and records an OUT movement. Services are skipped. A sale
 * is never blocked by low stock (stock may go negative and show as a shortage).
 */
export async function deductStockForSale(
    db: Db,
    tenantId: string,
    lines: { productId: string | null | undefined; quantity: number }[],
    reference: string,
    warehouseId?: string | null
): Promise<void> {
    const wanted = lines.filter((l) => l.productId && Number(l.quantity) > 0) as { productId: string; quantity: number }[]
    if (wanted.length === 0) return
    const products: { id: string; type: string }[] = await db.product.findMany({
        where: { tenantId, id: { in: [...new Set(wanted.map((l) => l.productId))] } },
        select: { id: true, type: true },
    })
    const goods = new Set(products.filter((p) => p.type === "PRODUCT").map((p) => p.id))
    const warehouse = warehouseId ?? (await defaultWarehouseId(db, tenantId))

    for (const line of wanted) {
        if (!goods.has(line.productId)) continue
        await shiftStock(db, tenantId, line.productId, warehouse, -Number(line.quantity), `Sale ${reference}`, reference, "Sales")
    }
}

/**
 * Changes one item's stock by `delta` (negative = out): the product's total, its stock in the
 * warehouse (if there is one) and an OUT/IN movement.
 */
async function shiftStock(db: Db, tenantId: string, productId: string, warehouse: string | null, delta: number, reason: string, reference: string, performedBy: string) {
    await db.product.updateMany({ where: { id: productId, tenantId }, data: { stockQty: { increment: delta } } })
    if (!warehouse) return
    const stock = await db.warehouseStock.findFirst({ where: { tenantId, warehouseId: warehouse, productId } })
    const previousQty = stock ? Number(stock.quantity) : 0
    const newQty = previousQty + delta
    if (stock) await db.warehouseStock.update({ where: { id: stock.id }, data: { quantity: newQty } })
    else await db.warehouseStock.create({ data: { tenantId, warehouseId: warehouse, productId, quantity: newQty } })
    await db.stockMovement.create({
        data: { tenantId, productId, warehouseId: warehouse, type: delta < 0 ? "OUT" : "IN", quantity: Math.abs(delta), previousQty, newQty, reason, referenceNo: reference, performedBy },
    })
}

/**
 * A rental asset made from an inventory item is one unit of it: while it is out on rent the unit
 * leaves stock, and it comes back when the unit is returned or its rental invoice cancelled.
 * Movements carry the reference (the rental invoice number that sent it out) and name
 * the asset, so each asset goes out and back once per reference however often this is called.
 */
export async function moveRentalStock(
    db: Db,
    tenantId: string,
    asset: { productId: string | null; warehouseId: string | null; assetCode: string; serialNumber?: string | null },
    reference: string,
    direction: "out" | "back"
): Promise<void> {
    if (!asset.productId) return
    const outReason = `Rental out ${asset.assetCode}`
    const item = await db.product.findFirst({ where: { id: asset.productId, tenantId }, select: { tracksSerials: true } })
    if (item?.tracksSerials) return moveRentalSerial(db, tenantId, { ...asset, productId: asset.productId }, reference, direction, outReason)
    const moves = await db.stockMovement.findMany({
        where: { tenantId, productId: asset.productId, referenceNo: reference, reason: { in: [outReason, `Rental return ${asset.assetCode}`] } },
        select: { reason: true, warehouseId: true },
    })
    const outs = moves.filter((m) => m.reason === outReason)
    const isOut = outs.length > moves.length - outs.length
    if (direction === "out" && !isOut) {
        const warehouse = asset.warehouseId ?? (await defaultWarehouseId(db, tenantId))
        await shiftStock(db, tenantId, asset.productId, warehouse, -1, outReason, reference, "Rentals")
    } else if (direction === "back" && isOut) {
        await shiftStock(db, tenantId, asset.productId, outs[outs.length - 1].warehouseId, 1, `Rental return ${asset.assetCode}`, reference, "Rentals")
    }
}

/**
 * moveRentalStock for an item with serial numbers (SERIAL_ITEMS_PLAN.md Step 6): the unit is the item's
 * serial with the same number; it goes on rent (ALLOCATED) and comes back, and stock is recounted from
 * the serials. The movement keeps the rental reason, so the once-per-reference check above still holds.
 */
async function moveRentalSerial(db: Db, tenantId: string, asset: { productId: string; assetCode: string; serialNumber?: string | null }, reference: string, direction: "out" | "back", outReason: string) {
    await lockItem(db, tenantId, asset.productId)
    const serial = asset.serialNumber
        ? await db.productSerial.findFirst({ where: { tenantId, productId: asset.productId, serialNumber: { equals: asset.serialNumber, mode: "insensitive" } }, select: { id: true, serialNumber: true, status: true } })
        : null
    if (!serial) throw new SerialError(`${asset.assetCode}: its serial number isn't in its item's stock. Add it on the item's page first.`)
    if (direction === "out" && serial.status === "ALLOCATED") return
    if (direction === "back" && serial.status !== "ALLOCATED") return
    const move = serialMove(serial.serialNumber, serial.status, direction === "out" ? "RENT_OUT" : "RENT_BACK")
    if ("problem" in move) throw new SerialError(`${asset.assetCode}: ${move.problem}`)
    await db.productSerial.update({ where: { id: serial.id }, data: { status: move.to } })
    await commitSerialStock(db, tenantId, asset.productId, { reason: direction === "out" ? outReason : `Rental return ${asset.assetCode}`, reference, performedBy: "Rentals" })
}

const LIVE_INVOICE = ["SENT", "VIEWED", "PARTIALLY_PAID", "PAID", "OVERDUE"]

/**
 * Makes an invoice's stock movements match its current lines (like the
 * ledger sync): an issued tax invoice takes its goods out of stock; editing
 * it moves only the difference; cancelling, deleting or turning it back to
 * draft puts the goods back. Movements are matched by the invoice number
 * (referenceNo) and a "Sale" reason, so sales made on the former POS terminal (recorded the same way)
 * are never counted twice. Pass the number explicitly for a deleted invoice.
 */
export async function syncInvoiceStock(tenantId: string, ref: { invoiceId?: string; invoiceNumber?: string }, db: Db = prisma): Promise<void> {
    const inv = ref.invoiceId
        ? await db.invoice.findFirst({
              where: { id: ref.invoiceId, tenantId },
              select: { invoiceNumber: true, status: true, type: true, kind: true, contactId: true, invoiceDate: true, items: { select: { id: true, productId: true, quantity: true, serialNumbers: true, product: { select: { type: true, tracksSerials: true } } } } },
          })
        : null
    const number = inv?.invoiceNumber ?? ref.invoiceNumber
    if (!number) return
    // Rental invoices move units out and back through moveRentalStock, never as a sale
    const live = inv && inv.kind === "STANDARD" && LIVE_INVOICE.includes(inv.status) && (inv.type === "TAX_INVOICE" || inv.type === "DEBIT_NOTE")

    const moves: { productId: string; warehouseId: string; type: string; quantity: unknown }[] = await db.stockMovement.findMany({
        where: { tenantId, referenceNo: number, reason: { startsWith: "Sale" } },
        select: { productId: true, warehouseId: true, type: true, quantity: true },
        orderBy: { createdAt: "asc" },
    })

    // Serial items go by serial (SERIAL_ITEMS_PLAN.md Step 4), unless this invoice already moved them by
    // quantity (sold before the item tracked serials): those stay counted by quantity
    const byQuantity = new Set(moves.map((m) => m.productId))
    const serialLines: InvoiceSerialLine[] = []
    const target = new Map<string, number>()
    if (live) {
        for (const i of inv.items) {
            if (!i.productId) continue
            if (i.product?.tracksSerials && i.product.type === "PRODUCT" && !byQuantity.has(i.productId)) {
                serialLines.push({ id: i.id, productId: i.productId, quantity: Number(i.quantity), serialNumbers: i.serialNumbers })
                continue
            }
            target.set(i.productId, (target.get(i.productId) || 0) + Number(i.quantity))
        }
    }
    await syncInvoiceSerials(db, tenantId, number, serialLines, inv ? { contactId: inv.contactId, date: inv.invoiceDate } : undefined)

    const current = new Map<string, number>()
    const lastWarehouse = new Map<string, string>()
    for (const m of moves) {
        current.set(m.productId, (current.get(m.productId) || 0) + (m.type === "OUT" ? 1 : -1) * Number(m.quantity))
        if (m.type === "OUT") lastWarehouse.set(m.productId, m.warehouseId)
    }

    const toDeduct: { productId: string; quantity: number }[] = []
    for (const productId of new Set([...target.keys(), ...current.keys()])) {
        const diff = Math.round(((target.get(productId) || 0) - (current.get(productId) || 0)) * 100) / 100
        if (diff > 0) toDeduct.push({ productId, quantity: diff })
        else if (diff < 0) await restoreStock(db, tenantId, productId, -diff, number, lastWarehouse.get(productId) ?? null)
    }
    if (toDeduct.length) await deductStockForSale(db, tenantId, toDeduct, number)
}

/** Puts goods back (sale cancelled, deleted or reduced) with an IN movement. */
async function restoreStock(db: Db, tenantId: string, productId: string, qty: number, reference: string, warehouseId: string | null) {
    const warehouse = warehouseId ?? (await defaultWarehouseId(db, tenantId))
    await shiftStock(db, tenantId, productId, warehouse, qty, `Sale reversal ${reference}`, reference, "Sales")
}

/** For actions: never fails the action; problems go to System Logs. */
export async function postInvoiceStock(tenantId: string, ref: { invoiceId?: string; invoiceNumber?: string }): Promise<void> {
    try {
        await syncInvoiceStock(tenantId, ref)
    } catch (err) {
        const { reportError } = await import("@/lib/error-reporting")
        await reportError({ source: "server", kind: "stock", path: "stock:invoice", message: `Stock update failed for invoice ${ref.invoiceNumber ?? ref.invoiceId}: ${err instanceof Error ? err.message : String(err)}`, stack: err instanceof Error ? err.stack : undefined })
    }
}
