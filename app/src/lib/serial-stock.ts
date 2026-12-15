import type { Prisma, SerialStatus, StockMovementType } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { cleanSerial, newSerialProblems, serialKey, serialMove, stockFromSerials, type SerialEvent } from "@/lib/serials"

/**
 * Stock of serial items (SERIAL_ITEMS_PLAN.md). The caller checks the user, module and tenant; every
 * function takes the transaction it runs in. A serial item's stock is never changed directly: its
 * serials change, then `commitSerialStock` recounts the item (total and per warehouse) from them and
 * records a stock movement for each warehouse whose count moved. So stock and serials always agree,
 * whichever screen or flow changed them.
 */

type Db = Prisma.TransactionClient | typeof prisma

export class SerialError extends Error {
    userFacing = true
}

/** Serialises changes to one item's serials (two people adding the same serial, or selling one unit twice) */
export async function lockItem(db: Db, tenantId: string, productId: string): Promise<{ id: string; name: string; type: string; tracksSerials: boolean }> {
    const rows = await db.$queryRaw<{ id: string; name: string; type: string; tracks_serials: boolean }[]>`
        select id, name, type::text as type, tracks_serials from products where id = ${productId}::uuid and tenant_id = ${tenantId}::uuid for update`
    if (!rows[0]) throw new SerialError("Item not found")
    return { id: rows[0].id, name: rows[0].name, type: rows[0].type, tracksSerials: rows[0].tracks_serials }
}

/**
 * Serial numbers already used in the business (keys from `serialKey`): every item's serials, rental
 * units and the old one-serial-per-item field. A rental unit or old field of `productId` itself is not
 * counted, since it is the same physical unit being recorded.
 */
export async function takenSerials(db: Db, tenantId: string, productId: string, wanted: string[]): Promise<Set<string>> {
    const values = [...new Set(wanted.map(cleanSerial).filter(Boolean))]
    if (values.length === 0) return new Set()
    const ci = values.map((v) => ({ equals: v, mode: "insensitive" as const }))
    const [serials, units, items] = await Promise.all([
        db.productSerial.findMany({ where: { tenantId, OR: ci.map((serialNumber) => ({ serialNumber })) }, select: { serialNumber: true } }),
        // `not` alone would skip units with no item (NULL)
        db.rentalAsset.findMany({ where: { tenantId, AND: [{ OR: [{ productId: null }, { productId: { not: productId } }] }, { OR: ci.map((serialNumber) => ({ serialNumber })) }] }, select: { serialNumber: true } }),
        db.product.findMany({ where: { tenantId, id: { not: productId }, OR: ci.map((serialNo) => ({ serialNo })) }, select: { serialNo: true } }),
    ])
    return new Set([...serials.map((s) => s.serialNumber), ...units.map((u) => u.serialNumber ?? ""), ...items.map((i) => i.serialNo ?? "")].filter(Boolean).map(serialKey))
}

/**
 * Recounts a serial item's stock from its serials and records what changed: one movement per warehouse
 * whose count moved (IN when it went up, `outType` when it went down). Returns the new total.
 */
export async function commitSerialStock(
    db: Db,
    tenantId: string,
    productId: string,
    log: { reason: string; reference?: string | null; performedBy: string; outType?: StockMovementType; inType?: StockMovementType },
): Promise<number> {
    const [serials, rows] = await Promise.all([
        db.productSerial.findMany({ where: { tenantId, productId }, select: { status: true, warehouseId: true } }),
        db.warehouseStock.findMany({ where: { tenantId, productId }, select: { id: true, warehouseId: true, quantity: true } }),
    ])
    const { total, byWarehouse } = stockFromSerials(serials)
    const before = new Map(rows.map((r) => [r.warehouseId, Number(r.quantity)]))
    for (const warehouseId of new Set([...before.keys(), ...byWarehouse.keys()])) {
        const was = before.get(warehouseId) ?? 0
        const now = byWarehouse.get(warehouseId) ?? 0
        if (was === now) continue
        const row = rows.find((r) => r.warehouseId === warehouseId)
        if (row) await db.warehouseStock.update({ where: { id: row.id }, data: { quantity: now } })
        else await db.warehouseStock.create({ data: { tenantId, warehouseId, productId, quantity: now } })
        await db.stockMovement.create({
            data: {
                tenantId, productId, warehouseId,
                type: now > was ? (log.inType ?? "IN") : (log.outType ?? "OUT"),
                quantity: Math.abs(now - was), previousQty: was, newQty: now,
                reason: log.reason.slice(0, 500), referenceNo: log.reference?.slice(0, 200) || null, performedBy: log.performedBy,
            },
        })
    }
    await db.product.updateMany({ where: { id: productId, tenantId }, data: { stockQty: total } })
    return total
}

/** Short list for a movement's reason: "PF4X2101, PF4X2102 and 3 more" */
export function serialSummary(serials: string[], shown = 5): string {
    const head = serials.slice(0, shown).join(", ")
    return serials.length > shown ? `${head} and ${serials.length - shown} more` : head
}

/**
 * Records new units of a serial item in a warehouse (stock in). Refuses the whole list if any serial is
 * blank, repeated or already used in the business.
 */
export async function addSerials(
    db: Db,
    input: { tenantId: string; productId: string; warehouseId: string; serials: string[]; reason: string; reference?: string | null; notes?: string | null; performedBy: string },
): Promise<number> {
    const item = await lockItem(db, input.tenantId, input.productId)
    if (!item.tracksSerials) throw new SerialError(`${item.name} doesn't track serial numbers`)
    const warehouse = await db.warehouse.findFirst({ where: { id: input.warehouseId, tenantId: input.tenantId }, select: { id: true } })
    if (!warehouse) throw new SerialError("Warehouse not found")
    const serials = input.serials.map(cleanSerial)
    const problems = newSerialProblems(serials, await takenSerials(db, input.tenantId, input.productId, serials))
    if (problems.length) throw new SerialError(problems.slice(0, 5).join(". "))
    await db.productSerial.createMany({
        data: serials.map((serialNumber) => ({ tenantId: input.tenantId, productId: input.productId, warehouseId: input.warehouseId, serialNumber, status: "AVAILABLE" as const, notes: input.notes?.trim().slice(0, 500) || null })),
    })
    return commitSerialStock(db, input.tenantId, input.productId, { reason: `${input.reason}: ${serialSummary(serials)}`, reference: input.reference, performedBy: input.performedBy })
}

/**
 * Moves chosen serials of one item through `event` (write off, maintenance, sale…), all or none: if any
 * serial can't take it, nothing changes and the message names it. `to` overrides fields on the changed
 * rows (a warehouse when a unit comes back, the invoice it was sold on).
 */
export async function changeSerials(
    db: Db,
    input: {
        tenantId: string; productId: string; serialIds: string[]; event: SerialEvent
        reason: string; reference?: string | null; performedBy: string
        set?: { warehouseId?: string | null; notes?: string | null }
        outType?: StockMovementType
    },
): Promise<{ serials: string[]; total: number }> {
    if (input.serialIds.length === 0) throw new SerialError("Choose at least one serial number")
    const item = await lockItem(db, input.tenantId, input.productId)
    const rows = await db.productSerial.findMany({ where: { tenantId: input.tenantId, productId: input.productId, id: { in: input.serialIds } }, select: { id: true, serialNumber: true, status: true } })
    if (rows.length !== new Set(input.serialIds).size) throw new SerialError(`A chosen serial number isn't recorded for ${item.name}`)
    const moves = rows.map((r) => ({ row: r, move: serialMove(r.serialNumber, r.status, input.event) }))
    const problems = moves.flatMap((m) => ("problem" in m.move ? [m.move.problem] : []))
    if (problems.length) throw new SerialError(problems.slice(0, 5).join(". "))
    const byStatus = new Map<SerialStatus, string[]>()
    for (const m of moves) if ("to" in m.move) byStatus.set(m.move.to, [...(byStatus.get(m.move.to) ?? []), m.row.id])
    for (const [status, ids] of byStatus) {
        await db.productSerial.updateMany({
            where: { tenantId: input.tenantId, id: { in: ids } },
            data: { status, ...(input.set?.warehouseId !== undefined ? { warehouseId: input.set.warehouseId } : {}), ...(input.set?.notes !== undefined ? { notes: input.set.notes?.trim().slice(0, 500) || null } : {}) },
        })
    }
    const serials = rows.map((r) => r.serialNumber)
    const total = await commitSerialStock(db, input.tenantId, input.productId, { reason: `${input.reason}: ${serialSummary(serials)}`, reference: input.reference, performedBy: input.performedBy, outType: input.outType })
    return { serials, total }
}

/** Moves units in stock to another warehouse (a transfer): an OUT from each old warehouse and an IN to the new one */
export async function moveSerials(
    db: Db,
    input: { tenantId: string; productId: string; serialIds: string[]; toWarehouseId: string; reason: string; performedBy: string },
): Promise<number> {
    if (input.serialIds.length === 0) throw new SerialError("Choose at least one serial number")
    await lockItem(db, input.tenantId, input.productId)
    const warehouse = await db.warehouse.findFirst({ where: { id: input.toWarehouseId, tenantId: input.tenantId }, select: { id: true } })
    if (!warehouse) throw new SerialError("Warehouse not found")
    const rows = await db.productSerial.findMany({ where: { tenantId: input.tenantId, productId: input.productId, id: { in: input.serialIds } }, select: { serialNumber: true, status: true } })
    if (rows.length !== new Set(input.serialIds).size) throw new SerialError("A chosen serial number isn't recorded for this item")
    const away = rows.filter((r) => !["AVAILABLE", "MAINTENANCE", "RETURNED"].includes(r.status))
    if (away.length) throw new SerialError(`Only units in stock can move between warehouses (${serialSummary(away.map((r) => r.serialNumber), 3)} isn't)`)
    await db.productSerial.updateMany({ where: { tenantId: input.tenantId, id: { in: input.serialIds } }, data: { warehouseId: input.toWarehouseId } })
    return commitSerialStock(db, input.tenantId, input.productId, { reason: `${input.reason}: ${serialSummary(rows.map((r) => r.serialNumber))}`, performedBy: input.performedBy, outType: "TRANSFER", inType: "TRANSFER" })
}

/**
 * Removes a serial typed by mistake: only a unit in stock that was never sold, rented or written off
 * (nothing else refers to it). Anything with history is written off instead.
 */
export async function removeSerial(db: Db, input: { tenantId: string; productId: string; serialId: string; performedBy: string }): Promise<number> {
    await lockItem(db, input.tenantId, input.productId)
    const row = await db.productSerial.findFirst({ where: { id: input.serialId, tenantId: input.tenantId, productId: input.productId }, select: { serialNumber: true, status: true } })
    if (!row) throw new SerialError("Serial number not found")
    if (row.status !== "AVAILABLE") throw new SerialError(`Serial ${row.serialNumber} has history; write it off instead`)
    const used = await db.rentalAsset.count({ where: { tenantId: input.tenantId, serialNumber: { equals: row.serialNumber, mode: "insensitive" } } })
    if (used) throw new SerialError(`Serial ${row.serialNumber} is a rental unit; retire the unit instead`)
    await db.productSerial.delete({ where: { id: input.serialId } })
    return commitSerialStock(db, input.tenantId, input.productId, { reason: `Serial removed (entered by mistake): ${row.serialNumber}`, performedBy: input.performedBy, outType: "ADJUSTMENT" })
}

/* ── Sales (Step 4) ── */

/** soldRef of a unit a credit note brought back from the invoice that sold it */
const creditRef = (creditNoteNumber: string) => `CN:${creditNoteNumber}`

export type InvoiceSerialLine = { id: string; productId: string; quantity: number; serialNumbers: string[] }

/**
 * Makes the serials sold on invoice `number` match its lines (like syncInvoiceStock does for quantities):
 * `lines` are the lines of serial items while the invoice is issued, [] when it is a draft, cancelled or
 * deleted. A line sells the serials typed on it; when it names fewer than its quantity the rest are
 * picked from units in stock and saved on the line, so the printed invoice names every unit. Units the
 * invoice no longer sells come back into stock. Units a credit note took back stay counted on the line.
 */
export async function syncInvoiceSerials(db: Db, tenantId: string, number: string, lines: InvoiceSerialLine[], sale?: { contactId: string | null; date: Date }): Promise<void> {
    const soldHere = await db.productSerial.findMany({ where: { tenantId, soldRef: number, status: "SOLD" }, select: { id: true, productId: true } })
    const productIds = [...new Set([...lines.map((l) => l.productId), ...soldHere.map((s) => s.productId)])].sort()
    if (productIds.length === 0) return
    const names = new Map<string, string>()
    for (const id of productIds) names.set(id, (await lockItem(db, tenantId, id)).name)

    const target = new Set<string>()
    const taken = new Set<string>()
    // Units on rent bought by the customer renting them (Step 5): serial id → its open hire
    const fromRent = new Map<string, { hireId: string; assetId: string }>()
    for (const line of lines) {
        const name = names.get(line.productId)!
        if (!Number.isInteger(line.quantity) || line.quantity < 0) throw new SerialError(`${name} is counted by serial number: its quantity must be a whole number`)
        const typed = [...new Set(line.serialNumbers.map(cleanSerial).filter(Boolean))]
        if (typed.length > line.quantity) throw new SerialError(`${name}: ${typed.length} serial numbers for a quantity of ${line.quantity}`)
        const found = typed.length
            ? await db.productSerial.findMany({ where: { tenantId, productId: line.productId, OR: typed.map((serialNumber) => ({ serialNumber: { equals: serialNumber, mode: "insensitive" as const } })) }, select: { id: true, serialNumber: true, status: true, soldRef: true } })
            : []
        const missing = typed.filter((t) => !found.some((f) => serialKey(f.serialNumber) === serialKey(t)))
        if (missing.length) throw new SerialError(`${name}: serial ${serialSummary(missing)} isn't recorded for this item`)
        const chosen = found.map((f) => f.serialNumber)
        for (const f of found) {
            if (taken.has(f.id)) throw new SerialError(`Serial ${f.serialNumber} is on two lines`)
            taken.add(f.id)
            // Taken back by a credit note: still this line's unit, but no longer sold
            if (f.status === "RETURNED" && f.soldRef?.startsWith("CN:")) continue
            if (f.status === "ALLOCATED") {
                const hire = await db.rentalHire.findFirst({ where: { tenantId, returnedAt: null, asset: { productId: line.productId, serialNumber: { equals: f.serialNumber, mode: "insensitive" } } }, select: { id: true, assetId: true, contactId: true } })
                if (!hire || hire.contactId !== sale?.contactId) throw new SerialError(`Serial ${f.serialNumber} is on rent with another customer`)
                fromRent.set(f.id, { hireId: hire.id, assetId: hire.assetId })
            } else if (!(f.status === "SOLD" && f.soldRef === number)) {
                const move = serialMove(f.serialNumber, f.status, "SELL")
                if ("problem" in move) throw new SerialError(move.problem)
            }
            target.add(f.id)
        }
        const short = line.quantity - found.length
        if (short > 0) {
            const spare = await db.productSerial.findMany({
                where: { tenantId, productId: line.productId, status: { in: ["AVAILABLE", "RETURNED"] }, id: { notIn: [...taken] } },
                select: { id: true, serialNumber: true },
                orderBy: { serialNumber: "asc" },
                take: short,
            })
            if (spare.length < short) throw new SerialError(`${name}: ${line.quantity} needed, ${found.length + spare.length} in stock`)
            for (const s of spare) { taken.add(s.id); target.add(s.id); chosen.push(s.serialNumber) }
            await db.invoiceItem.update({ where: { id: line.id }, data: { serialNumbers: chosen } })
        } else if (chosen.join("\n") !== line.serialNumbers.join("\n")) {
            await db.invoiceItem.update({ where: { id: line.id }, data: { serialNumbers: chosen } }) // spelling as recorded
        }
    }

    const sell = [...target].filter((id) => !soldHere.some((s) => s.id === id))
    const unsell = soldHere.filter((s) => !target.has(s.id)).map((s) => s.id)
    if (sell.length) await db.productSerial.updateMany({ where: { tenantId, id: { in: sell } }, data: { status: "SOLD", soldRef: number } })
    // A rented unit sold: its hire ends on the invoice date and the rental unit is retired
    const soldNote = `Sold on ${number}`
    for (const [, r] of fromRent) {
        await db.rentalHire.update({ where: { id: r.hireId }, data: { returnedAt: sale!.date, returnNotes: soldNote } })
        await db.rentalAsset.updateMany({ where: { id: r.assetId, tenantId }, data: { status: "RETIRED" } })
    }
    if (unsell.length) {
        // Back where they were: on rent again with the customer when the sale had ended a hire, else in stock
        const rows = await db.productSerial.findMany({ where: { id: { in: unsell } }, select: { id: true, productId: true, serialNumber: true } })
        for (const row of rows) {
            const hire = await db.rentalHire.findFirst({ where: { tenantId, returnNotes: soldNote, asset: { productId: row.productId, serialNumber: { equals: row.serialNumber, mode: "insensitive" } } }, select: { id: true, assetId: true } })
            if (hire) {
                await db.rentalHire.update({ where: { id: hire.id }, data: { returnedAt: null, returnNotes: null } })
                await db.rentalAsset.updateMany({ where: { id: hire.assetId, tenantId }, data: { status: "RENTED" } })
            }
            await db.productSerial.update({ where: { id: row.id }, data: { status: hire ? "ALLOCATED" : "AVAILABLE", soldRef: null } })
        }
    }
    if (!sell.length && !unsell.length) return
    const changed = await db.productSerial.findMany({ where: { id: { in: [...sell, ...unsell] } }, select: { productId: true, serialNumber: true } })
    for (const productId of new Set(changed.map((c) => c.productId))) {
        const mine = changed.filter((c) => c.productId === productId).map((c) => c.serialNumber)
        // "Sold", not "Sale": syncInvoiceStock reads "Sale…" movements as quantity sales
        await commitSerialStock(db, tenantId, productId, { reason: `Sold on ${number}: ${serialSummary(mine)}`, reference: number, performedBy: "Sales" })
    }
}

/**
 * A credit note restocks `quantity` units of a serial item sold on invoice `invoiceNumber`: they come
 * back into `warehouseId` as returned (in stock). shortcut: takes the units in serial order, not chosen
 * ones; add a picker on the credit note if customers return particular units.
 */
export async function returnSoldSerials(db: Db, input: { tenantId: string; productId: string; invoiceNumber: string | null; creditNoteNumber: string; quantity: number; warehouseId: string }): Promise<void> {
    const name = (await lockItem(db, input.tenantId, input.productId)).name
    if (!input.invoiceNumber) throw new SerialError(`${name} is counted by serial number: choose the invoice it was sold on to put it back in stock`)
    if (!Number.isInteger(input.quantity)) throw new SerialError(`${name} is counted by serial number: its quantity must be a whole number`)
    const sold = await db.productSerial.findMany({ where: { tenantId: input.tenantId, productId: input.productId, soldRef: input.invoiceNumber, status: "SOLD" }, select: { id: true, serialNumber: true }, orderBy: { serialNumber: "asc" }, take: input.quantity })
    if (sold.length < input.quantity) throw new SerialError(`${name}: only ${sold.length} sold on ${input.invoiceNumber} can come back`)
    await db.productSerial.updateMany({ where: { id: { in: sold.map((s) => s.id) } }, data: { status: "RETURNED", soldRef: creditRef(input.creditNoteNumber), warehouseId: input.warehouseId } })
    await commitSerialStock(db, input.tenantId, input.productId, { reason: `Customer return via credit note ${input.creditNoteNumber}: ${serialSummary(sold.map((s) => s.serialNumber))}`, reference: input.creditNoteNumber, performedBy: "Sales", inType: "RETURN" })
}

/** A voided credit note: the units it took back are sold again on their invoice */
export async function undoSerialReturn(db: Db, input: { tenantId: string; productId: string; invoiceNumber: string; creditNoteNumber: string; quantity: number }): Promise<void> {
    const name = (await lockItem(db, input.tenantId, input.productId)).name
    const back = await db.productSerial.findMany({ where: { tenantId: input.tenantId, productId: input.productId, soldRef: creditRef(input.creditNoteNumber), status: "RETURNED" }, select: { id: true, serialNumber: true } })
    if (back.length < input.quantity) throw new SerialError(`${name}: some units this credit note took back have been sold, rented or written off since, so it can't be voided`)
    await db.productSerial.updateMany({ where: { id: { in: back.map((s) => s.id) } }, data: { status: "SOLD", soldRef: input.invoiceNumber } })
    await commitSerialStock(db, input.tenantId, input.productId, { reason: `Credit note ${input.creditNoteNumber} voided: ${serialSummary(back.map((s) => s.serialNumber))}`, reference: input.creditNoteNumber, performedBy: "Sales", outType: "ADJUSTMENT" })
}
