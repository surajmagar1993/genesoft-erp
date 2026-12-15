import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { nextSequence } from "@/lib/sequence"
import { nextInvoiceNumber } from "@/lib/invoice-number"
import { buildInvoiceLines, contactPlaceOfSupply } from "@/lib/invoice-lines"
import { getTenantTaxContext } from "@/lib/tenant-tax"
import { assertOpenPeriod } from "@/lib/period-lock"
import { planLimitError } from "@/lib/plan-limits"
import { assertCreditLimit } from "@/lib/credit-limit"
import { recordContactTransaction } from "@/lib/contact-ledger"
import { syncLedgerIn } from "@/lib/ledger"
import { moveRentalStock } from "@/lib/stock"
import { serialKey } from "@/lib/serials"
import { dueDateFor, type PaymentTerms } from "@/lib/payment-terms"
import { roundMoney } from "@/lib/gst-engine"
import { fireWorkflowEvent } from "@/lib/workflow-engine"
import { addDays, dayOf, isDay, nextRentalPeriod, periodDays, rentalLineDescription, rentalLineParts, rentalPeriodEnd, type RentalPeriodKind } from "@/lib/rental-period"

/**
 * Rentals as rental invoices (RENTAL_INVOICES_PLAN.md, Step 1). A rental invoice is an ordinary
 * invoice (kind RENTAL, numbered RNT-…): its lines rent out units (rental_assets, one per serial
 * number), listed in the line's description and in invoice_line_units. Issuing it sends units out
 * (status RENTED, a rental_hires row, one unit out of stock) unless they are already out with the
 * same customer on the rental it continues. Server-only; callers check the user and the plan.
 */

type Tx = Prisma.TransactionClient

/** What a line rents: items sharing a model number, one inventory item, or rental units with the same name */
export type RentalModel = { modelNo: string } | { productId: string } | { assetName: string }

export interface RentalLineInput {
    model: RentalModel
    /** Printed name; defaults to the model's item or unit name */
    name?: string
    /** Description or specification printed under the name */
    description?: string
    quantity: number
    /** Price per unit for the period (Month, Week), or per day for a Custom period */
    rate: number
    taxRate?: number
    /** Units chosen by hand (asset ids or serial numbers); the rest are picked automatically */
    assetIds?: string[]
    serials?: string[]
}

export interface RentalInvoiceInput {
    contactId: string
    invoiceDate: string
    paymentTerms?: PaymentTerms | null
    /** Needed when paymentTerms is CUSTOM or not given */
    dueDate?: string
    period: { kind: RentalPeriodKind; from: string; to?: string }
    lines: RentalLineInput[]
    notes?: string | null
    terms?: string | null
    /** false: saved as a draft (units picked, nothing sent out) */
    issue: boolean
    /** The rental invoice this one continues (Bill next period) */
    prevInvoiceId?: string | null
}

type Unit = { id: string; assetCode: string; serialNumber: string | null; productId: string | null; warehouseId: string | null; name: string; /** made from stock by this save */ isNew?: boolean }
const UNIT = { id: true, assetCode: true, serialNumber: true, productId: true, warehouseId: true, name: true } as const
const ci = (v: string) => ({ equals: v.trim(), mode: "insensitive" as const })

/** The inventory items a model stands for (active goods only) */
async function itemsOf(tx: Tx, tenantId: string, model: RentalModel) {
    if ("assetName" in model) return []
    return tx.product.findMany({
        where: { tenantId, type: "PRODUCT", isActive: true, ...("modelNo" in model ? { modelNo: ci(model.modelNo) } : { id: model.productId }) },
        select: { id: true, name: true, category: true, description: true, serialNo: true, stockQty: true, tracksSerials: true },
        orderBy: [{ serialNo: "asc" }, { name: "asc" }, { id: "asc" }],
    })
}

/**
 * Items with serial numbers (SERIAL_ITEMS_PLAN.md Step 6): a unit of one can go out only while its serial
 * is in the item's stock. Returns a test for a unit (true for units of other items).
 */
async function serialUnitTest(tx: Tx, tenantId: string, items: { id: string; tracksSerials: boolean }[]): Promise<(u: { productId: string | null; serialNumber: string | null }) => boolean> {
    const tracked = new Set(items.filter((i) => i.tracksSerials).map((i) => i.id))
    if (tracked.size === 0) return () => true
    const onHand = new Set((await tx.productSerial.findMany({ where: { tenantId, productId: { in: [...tracked] }, status: { in: ["AVAILABLE", "RETURNED"] } }, select: { serialNumber: true } })).map((x) => serialKey(x.serialNumber)))
    return (u) => !u.productId || !tracked.has(u.productId) || (!!u.serialNumber && onHand.has(serialKey(u.serialNumber)))
}

function unitsWhere(tenantId: string, model: RentalModel, productIds: string[]): Prisma.RentalAssetWhereInput {
    if ("assetName" in model) return { tenantId, productId: null, name: ci(model.assetName) }
    return { tenantId, productId: { in: productIds } }
}

async function newUnit(tx: Tx, tenantId: string, from: { id: string; name: string; category: string | null; description: string | null }, serialNumber: string | null, rate: number): Promise<Unit> {
    return tx.rentalAsset.create({
        data: {
            tenantId,
            assetCode: await nextSequence(tx, "rentalAsset", tenantId, "AST-", 3),
            name: from.name,
            category: from.category?.trim() || "General",
            serialNumber,
            dailyRate: rate,
            productId: from.id,
            description: from.description,
        },
        select: UNIT,
    }).then((u) => ({ ...u, isNew: true }))
}

/**
 * Free units of a model with serial numbers first (owner decision 3), in this order: units already
 * made, inventory items of the model that carry their own serial number, the item's serials in
 * Batch & serial; then units without a serial, then new ones from stock. Units made here are
 * plain register entries (AVAILABLE) until an issued invoice sends them out.
 */
async function pickUnits(tx: Tx, tenantId: string, model: RentalModel, count: number, exclude: Set<string>, rate: number): Promise<Unit[]> {
    const items = await itemsOf(tx, tenantId, model)
    const productIds = items.map((i) => i.id)
    const canGo = await serialUnitTest(tx, tenantId, items)
    const picked: Unit[] = []
    const take = (u: Unit[]) => {
        for (const x of u) if (picked.length < count && !exclude.has(x.id) && canGo(x)) { picked.push(x); exclude.add(x.id) }
    }
    const free = (serial: boolean) =>
        tx.rentalAsset.findMany({
            where: { ...unitsWhere(tenantId, model, productIds), status: "AVAILABLE", serialNumber: serial ? { not: null } : null, id: { notIn: [...exclude] } },
            orderBy: { assetCode: "asc" },
            // Units of serial items may be skipped (serial sold or written off): look past `count`
            take: items.some((i) => i.tracksSerials) ? undefined : count,
            select: UNIT,
        })

    take(await free(true))
    if (picked.length < count && items.length) {
        // Items carrying their own serial (one item per unit), not yet a rental unit
        const used = new Set((await tx.rentalAsset.findMany({ where: { tenantId, productId: { in: productIds }, status: { not: "RETIRED" } }, select: { productId: true } })).map((a) => a.productId))
        const taken = new Set((await tx.rentalAsset.findMany({ where: { tenantId, serialNumber: { in: items.flatMap((i) => (i.serialNo?.trim() ? [i.serialNo.trim()] : [])) } }, select: { serialNumber: true } })).map((a) => a.serialNumber))
        for (const item of items) {
            if (picked.length >= count) break
            const serial = item.serialNo?.trim()
            if (!serial || used.has(item.id) || taken.has(serial) || !(Number(item.stockQty) > 0)) continue
            take([await newUnit(tx, tenantId, item, serial, rate)])
        }
    }
    if (picked.length < count && items.length) {
        // Batch & serial: many serials under one item
        const serials = await tx.productSerial.findMany({ where: { tenantId, productId: { in: productIds }, status: { in: ["AVAILABLE", "RETURNED"] } }, orderBy: { serialNumber: "asc" }, select: { productId: true, serialNumber: true } })
        const taken = new Set((await tx.rentalAsset.findMany({ where: { tenantId, serialNumber: { in: serials.map((s) => s.serialNumber) } }, select: { serialNumber: true } })).map((a) => a.serialNumber))
        for (const s of serials) {
            if (picked.length >= count) break
            if (taken.has(s.serialNumber)) continue
            take([await newUnit(tx, tenantId, items.find((i) => i.id === s.productId)!, s.serialNumber, rate)])
        }
    }
    if (picked.length < count) take(await free(false))
    for (const item of items) {
        if (picked.length >= count) break
        if (item.tracksSerials) continue // a unit of a serial item is always one of its serials
        // No serial left: one unit per piece in stock that isn't a rental unit already (rented ones have left stock)
        const inStock = await tx.rentalAsset.count({ where: { tenantId, productId: item.id, status: { notIn: ["RETIRED", "RENTED"] } } })
        const spare = Math.floor(Number(item.stockQty)) - inStock
        for (let i = 0; i < spare && picked.length < count; i++) take([await newUnit(tx, tenantId, item, null, rate)])
    }
    return picked
}

/**
 * A unit of the line's model by serial number (typed or scanned): a rental unit, else an inventory
 * item or Batch & serial entry made into one. A serial recorded nowhere yet is the serial of a piece
 * in stock that had none: it goes on a free unit of the model without a serial, else on a new unit
 * from spare stock. A serial that belongs to another item is refused.
 */
async function unitForSerial(tx: Tx, tenantId: string, model: RentalModel, serial: string, rate: number, exclude: Set<string>): Promise<Unit> {
    const s = serial.trim()
    const items = await itemsOf(tx, tenantId, model)
    const productIds = items.map((i) => i.id)
    const ofModel = (productId: string | null, name: string) => ("assetName" in model ? !productId && name.trim().toLowerCase() === model.assetName.trim().toLowerCase() : !!productId && productIds.includes(productId))
    const notThis = (name: string) => new Error(`${s} is a ${name}, not the item on this line`)

    const unit = await tx.rentalAsset.findFirst({ where: { tenantId, serialNumber: ci(s) }, select: { ...UNIT, status: true } })
    if (unit) {
        // Only a free unit can go on a new invoice (pickUnits takes the same ones)
        if (unit.status !== "AVAILABLE") throw new Error(`${unit.serialNumber} is ${UNIT_STATE[unit.status] ?? "not available"}`)
        if (!ofModel(unit.productId, unit.name)) throw notThis(unit.name)
        if (!(await serialUnitTest(tx, tenantId, items))(unit)) throw new Error(`${unit.serialNumber} isn't in stock (sold, written off or in maintenance)`)
        const { status: _status, ...free } = unit
        return free
    }
    const item = await tx.product.findFirst({ where: { tenantId, serialNo: ci(s) }, select: { id: true, name: true, category: true, description: true, serialNo: true, stockQty: true } })
    if (item) {
        if (!productIds.includes(item.id)) throw notThis(item.name)
        if (!(Number(item.stockQty) > 0)) throw new Error(`${s} isn't in stock`)
        return newUnit(tx, tenantId, item, item.serialNo ?? s, rate)
    }
    const entry = await tx.productSerial.findFirst({ where: { tenantId, serialNumber: ci(s) }, select: { serialNumber: true, status: true, product: { select: { id: true, name: true, category: true, description: true, stockQty: true } } } })
    if (entry) {
        if (!productIds.includes(entry.product.id)) throw notThis(entry.product.name)
        if (!["AVAILABLE", "RETURNED"].includes(entry.status) || !(Number(entry.product.stockQty) > 0)) throw new Error(`${s} isn't in stock`)
        return newUnit(tx, tenantId, entry.product, entry.serialNumber, rate)
    }
    // A new serial: on a free unit of this model that has none, else on a new unit from spare stock.
    // Never for serial items: their units are their recorded serials
    if (items.length && items.every((i) => i.tracksSerials)) throw new Error(`${s} isn't recorded for ${items[0].name}. Stock it in on the item's page first.`)
    const bare = await tx.rentalAsset.findFirst({
        where: { ...unitsWhere(tenantId, model, productIds), status: "AVAILABLE", serialNumber: null, id: { notIn: [...exclude] } },
        orderBy: { assetCode: "asc" },
        select: { id: true },
    })
    if (bare) return tx.rentalAsset.update({ where: { id: bare.id }, data: { serialNumber: s }, select: UNIT })
    for (const i of items) {
        if (i.serialNo?.trim() || i.tracksSerials) continue // one piece with its own serial already
        const held = await tx.rentalAsset.count({ where: { tenantId, productId: i.id, status: { notIn: ["RETIRED", "RENTED"] } } })
        if (Math.floor(Number(i.stockQty)) - held > 0) return newUnit(tx, tenantId, i, s, rate)
    }
    throw new Error(`${s} isn't recorded anywhere, and no unit of this item without a serial is free to take it`)
}

const UNIT_STATE: Record<string, string> = { RENTED: "out on rent", MAINTENANCE: "in maintenance", RETIRED: "retired" }

async function modelName(tx: Tx, tenantId: string, model: RentalModel, units: Unit[]): Promise<string> {
    if ("productId" in model) {
        const p = await tx.product.findFirst({ where: { id: model.productId, tenantId }, select: { name: true } })
        if (p) return p.name
    }
    if ("modelNo" in model) {
        // Items sharing a model number may have per-unit names; print the model's common name
        const first = units[0]?.name
        return first && units.every((u) => u.name === first) ? first : model.modelNo.trim()
    }
    return units[0]?.name ?? ("assetName" in model ? model.assetName : "Rental")
}

type PickedLine = { input: RentalLineInput; units: Unit[]; name: string }

/** Units for every line: chosen ones first, then picked; none on two lines. A line may come back short. */
async function unitsForLines(tx: Tx, tenantId: string, input: RentalLineInput[]): Promise<PickedLine[]> {
    const used = new Set<string>()
    const take = (u: Unit) => {
        if (used.has(u.id)) throw new Error(`${u.serialNumber ?? u.assetCode} is on this invoice twice`)
        used.add(u.id)
        return u
    }
    // Units chosen on any line first, so a line's automatic picks never take a serial typed on a later line
    const chosen: Unit[][] = []
    for (const l of input) {
        const mine: Unit[] = []
        for (const id of l.assetIds ?? []) {
            const u = await tx.rentalAsset.findFirst({ where: { id, tenantId, status: { not: "RETIRED" } }, select: UNIT })
            if (!u) throw new Error("A chosen unit wasn't found")
            mine.push(take(u))
        }
        for (const s of l.serials ?? []) mine.push(take(await unitForSerial(tx, tenantId, l.model, s, l.rate, used)))
        if (mine.length > l.quantity) throw new Error(`More units chosen than the quantity (${l.quantity})`)
        chosen.push(mine)
    }
    const lines: PickedLine[] = []
    for (const [i, l] of input.entries()) {
        const units = [...chosen[i], ...(await pickUnits(tx, tenantId, l.model, l.quantity - chosen[i].length, used, l.rate))]
        lines.push({ input: l, units, name: l.name?.trim() || (await modelName(tx, tenantId, l.model, units)) })
    }
    return lines
}

/** Thrown to roll a preview back */
class Preview {}

/**
 * The units each line would get, without saving anything: the same picking as a save, in a
 * transaction that is rolled back (units it would make from stock aren't kept). For the form.
 */
export async function previewRentalUnits(tenantId: string, input: RentalLineInput[]): Promise<{ name: string; wanted: number; units: { serialNumber: string | null; assetCode: string | null; out: boolean }[] }[]> {
    let result: Awaited<ReturnType<typeof previewRentalUnits>> = []
    try {
        await prisma.$transaction(async (tx: Tx) => {
            const lines = await unitsForLines(tx, tenantId, input)
            const ids = lines.flatMap((l) => l.units.map((u) => u.id))
            const out = new Set((await tx.rentalAsset.findMany({ where: { tenantId, id: { in: ids }, status: { not: "AVAILABLE" } }, select: { id: true } })).map((u) => u.id))
            // Units made from stock here are rolled back: their codes won't exist, so none is shown
            result = lines.map((l) => ({ name: l.name, wanted: l.input.quantity, units: l.units.map((u) => ({ serialNumber: u.serialNumber, assetCode: u.isNew ? null : u.assetCode, out: out.has(u.id) })) }))
            throw new Preview()
        }, { timeout: 60_000, maxWait: 15_000 })
    } catch (e) {
        if (!(e instanceof Preview)) throw e
    }
    return result
}

const moneyText = (n: number) => roundMoney(n).toFixed(2)

/** Saves a rental invoice (draft or issued) with its units picked; returns its id. */
export async function saveRentalInvoice(tenantId: string, input: RentalInvoiceInput): Promise<{ id: string; invoiceNumber: string }> {
    const contact = await prisma.contact.findFirst({ where: { id: input.contactId, tenantId }, select: { id: true, displayName: true, email: true, phone: true, gstin: true, billingAddress: true } })
    if (!contact) throw new Error("Customer not found")
    if (!input.lines.length) throw new Error("Add at least one item to rent")
    if (!isDay(input.invoiceDate)) throw new Error("Choose the invoice date")
    if (input.dueDate && !isDay(input.dueDate)) throw new Error("Choose the due date")
    const from = input.period.from
    const to = rentalPeriodEnd(input.period.kind, from, input.period.to)
    const custom = input.period.kind === "CUSTOM"
    const days = periodDays(from, to)
    const due = input.paymentTerms && input.paymentTerms !== "CUSTOM" ? dueDateFor(input.paymentTerms, input.invoiceDate) : input.dueDate
    if (!due || due < input.invoiceDate) throw new Error("Choose a due date on or after the invoice date")
    for (const l of input.lines) {
        if (!Number.isInteger(l.quantity) || l.quantity < 1) throw new Error("Each line needs a whole number of units, 1 or more")
        if (!(l.rate >= 0)) throw new Error("A rate can't be negative")
    }
    if (input.prevInvoiceId) {
        // A next period continues an issued rental of this customer's, in this business
        const prev = await prisma.invoice.findFirst({ where: { id: input.prevInvoiceId, tenantId, kind: "RENTAL", contactId: contact.id, status: { notIn: ["DRAFT", "CANCELLED"] } }, select: { id: true } })
        if (!prev) throw new Error("The rental invoice this one continues wasn't found")
    }
    await assertOpenPeriod(tenantId, input.invoiceDate)
    const limit = await planLimitError(tenantId, "invoicesPerMonth")
    if (limit) throw new Error(limit)
    const taxCtx = await getTenantTaxContext(tenantId)
    const india = taxCtx.regime.mode === "IN_GST"
    const placeOfSupply = contactPlaceOfSupply(contact)

    const save = (invoiceNumber: string) => prisma.$transaction(async (tx: Tx) => {
        const lines = await unitsForLines(tx, tenantId, input.lines)
        const short = lines.find((l) => l.units.length < l.input.quantity)
        if (short) throw new Error(`Only ${short.units.length} free unit${short.units.length === 1 ? "" : "s"} of ${short.name}; the line asks for ${short.input.quantity}`)

        const built = await buildInvoiceLines(tenantId, lines.map(({ input: l, units, name }) => ({
            description: rentalLineDescription({ name, details: l.description, from, to, units, perDay: custom ? { rate: moneyText(l.rate) } : null }),
            hsnSacCode: india ? "9973" : null, // SAC: leasing or rental services
            quantity: l.quantity,
            unitPrice: roundMoney(custom ? l.rate * days : l.rate),
            taxRate: l.taxRate,
            // No productId: a rental line is never a sale of stock
        })), placeOfSupply, undefined, taxCtx)

        const inv = await tx.invoice.create({
            data: {
                tenantId,
                contactId: contact.id,
                invoiceNumber,
                type: "TAX_INVOICE",
                kind: "RENTAL",
                status: "DRAFT",
                invoiceDate: new Date(`${input.invoiceDate}T00:00:00Z`),
                dueDate: new Date(`${due}T00:00:00Z`),
                billTo: { name: contact.displayName, email: contact.email, phone: contact.phone, address: contact.billingAddress ?? null, gstin: contact.gstin ?? null },
                placeOfSupply,
                subtotal: built.subtotal,
                taxAmount: built.taxAmount,
                discount: built.discount,
                total: built.total,
                currencyCode: built.currencyCode,
                paymentTerms: input.paymentTerms ?? null,
                notes: input.notes?.trim() || null,
                terms: input.terms?.trim() || null,
                rentalFrom: new Date(`${from}T00:00:00Z`),
                rentalTo: new Date(`${to}T00:00:00Z`),
                rentalPeriod: input.period.kind,
                rentalPrevInvoiceId: input.prevInvoiceId ?? null,
            },
            select: { id: true, invoiceNumber: true },
        })
        for (let i = 0; i < lines.length; i++) {
            const item = await tx.invoiceItem.create({ data: { ...built.items[i], invoiceId: inv.id }, select: { id: true } })
            await tx.invoiceLineUnit.createMany({
                data: lines[i].units.map((u) => ({ tenantId, invoiceItemId: item.id, assetId: u.id, serialNumber: u.serialNumber, assetCode: u.assetCode })),
            })
        }
        if (input.issue) await issueIn(tx, tenantId, inv.id)
        return inv
    }, { timeout: 60_000, maxWait: 15_000 })

    const inv = await withNextRentalNumber(tenantId, save)
    const saved = await prisma.invoice.findFirst({ where: { id: inv.id, tenantId }, select: { total: true, status: true } })
    fireWorkflowEvent(tenantId, "INVOICE_CREATED", { total: Number(saved?.total ?? 0), customerName: contact.displayName, status: saved?.status, invoiceNumber: inv.invoiceNumber }, inv.id)
    return inv
}

/** Runs `save` with the next number in the rental series; two saves at once can be given the same number, so take the next one */
async function withNextRentalNumber<T>(tenantId: string, save: (invoiceNumber: string) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
        try {
            return await save(await nextInvoiceNumber(tenantId, "RENTAL"))
        } catch (err) {
            if ((err as { code?: unknown }).code !== "P2002" || attempt >= 4) throw err
        }
    }
}

/**
 * Issues a rental invoice inside the caller's transaction: units go out (or, on a next-period
 * invoice, are checked to be still out with this customer and their paid-until date moves on),
 * then the customer statement entry and the journal, as for any issued invoice.
 */
async function issueIn(tx: Tx, tenantId: string, id: string): Promise<void> {
    const inv = await tx.invoice.findFirst({
        where: { id, tenantId, kind: "RENTAL" },
        select: {
            id: true, status: true, invoiceNumber: true, contactId: true, total: true, currencyCode: true, invoiceDate: true, rentalFrom: true, rentalTo: true, rentalPrevInvoiceId: true,
            items: { select: { units: { select: { assetId: true, serialNumber: true, assetCode: true, asset: { select: UNIT } } } } },
        },
    })
    if (!inv) throw new Error("Rental invoice not found")
    if (inv.status !== "DRAFT") throw new Error("This rental invoice has already been issued")
    // The customer's row is locked while their balance is checked and raised (as issueDraftInvoice)
    await tx.$queryRaw`select id from contacts where id = ${inv.contactId}::uuid and tenant_id = ${tenantId}::uuid for update`
    await assertCreditLimit(tenantId, inv.contactId, Number(inv.total), tx)
    const { count } = await tx.invoice.updateMany({ where: { id, tenantId, status: "DRAFT" }, data: { status: "SENT" } })
    if (count !== 1) throw new Error("This rental invoice has already been issued")

    for (const unit of inv.items.flatMap((i) => i.units)) {
        const label = unit.serialNumber ?? unit.assetCode
        const open = await tx.rentalHire.findFirst({ where: { tenantId, assetId: unit.assetId, returnedAt: null }, select: { id: true, contactId: true } })
        if (inv.rentalPrevInvoiceId) {
            // Next period: the unit must still be out with this customer and paid up to the day before this
            // period, so the same period can't be billed twice (two drafts) and paid-until never moves back
            if (!open || open.contactId !== inv.contactId) throw new Error(`${label} is no longer out with this customer. Remove it from this invoice.`)
            const moved = await tx.rentalHire.updateMany({ where: { id: open.id, returnedAt: null, paidUntil: new Date(`${addDays(dayOf(inv.rentalFrom!), -1)}T00:00:00Z`) }, data: { paidUntil: inv.rentalTo! } })
            if (moved.count !== 1) throw new Error(`${label} isn't paid up to the day before this period: it was billed for it already or a period is missing`)
            continue
        }
        if (open) throw new Error(`${label} is already out on rent`)
        // The status condition makes two invoices issued at the same moment unable to send out the same unit
        const sent = await tx.rentalAsset.updateMany({ where: { id: unit.assetId, tenantId, status: "AVAILABLE" }, data: { status: "RENTED" } })
        if (sent.count !== 1) throw new Error(`${label} isn't free to rent (out on rent, in maintenance or retired)`)
        await tx.rentalHire.create({
            data: { tenantId, assetId: unit.assetId, contactId: inv.contactId, outInvoiceId: inv.id, outDate: inv.rentalFrom!, paidUntil: inv.rentalTo! },
        })
        await moveRentalStock(tx, tenantId, unit.asset, inv.invoiceNumber, "out")
    }

    await recordContactTransaction(tenantId, {
        contactId: inv.contactId,
        type: "INVOICE",
        amount: Number(inv.total),
        currencyCode: inv.currencyCode,
        referenceId: inv.id,
        description: `Rental invoice ${inv.invoiceNumber}`,
        date: inv.invoiceDate,
    }, tx)
    await syncLedgerIn(tx, tenantId, { kind: "invoice", id: inv.id })
}

/** Issues a draft rental invoice (Send / Mark as sent on a rental draft come here). */
export async function issueRentalInvoice(tenantId: string, id: string): Promise<void> {
    const inv = await prisma.invoice.findFirst({ where: { id, tenantId, kind: "RENTAL" }, select: { invoiceDate: true } })
    if (!inv) throw new Error("Rental invoice not found")
    await assertOpenPeriod(tenantId, inv.invoiceDate)
    await prisma.$transaction((tx: Tx) => issueIn(tx, tenantId, id), { timeout: 60_000, maxWait: 15_000 })
}

/**
 * Bill next period: a draft rental invoice for the units of `invoiceId` still out with the
 * customer, for the period after it, same rates and kind of period. Once per invoice.
 */
export async function billNextPeriod(tenantId: string, invoiceId: string, invoiceDate = dayOf(new Date())): Promise<{ id: string; invoiceNumber: string }> {
    const prev = await prisma.invoice.findFirst({
        where: { id: invoiceId, tenantId, kind: "RENTAL" },
        select: {
            id: true, status: true, contactId: true, paymentTerms: true, invoiceDate: true, dueDate: true, notes: true, terms: true,
            rentalFrom: true, rentalTo: true, rentalPeriod: true,
            items: { select: { description: true, unitPrice: true, quantity: true, cgstRate: true, sgstRate: true, igstRate: true, vatRate: true, units: { select: { assetId: true } } } },
        },
    })
    if (!prev) throw new Error("Rental invoice not found")
    if (prev.status === "DRAFT" || prev.status === "CANCELLED") throw new Error("Issue this rental invoice before billing the next period")
    if (await prisma.invoice.count({ where: { tenantId, rentalPrevInvoiceId: prev.id, status: { not: "CANCELLED" } } })) {
        throw new Error("The next period has already been billed")
    }
    const kind = prev.rentalPeriod as RentalPeriodKind
    const next = nextRentalPeriod(kind, dayOf(prev.rentalFrom!), dayOf(prev.rentalTo!))
    // Units of this rental still out with the customer and paid up to its end (not one that came back and went out again)
    const out = new Set((await prisma.rentalHire.findMany({ where: { tenantId, contactId: prev.contactId, returnedAt: null, paidUntil: prev.rentalTo! }, select: { assetId: true } })).map((h) => h.assetId))
    const days = periodDays(dayOf(prev.rentalFrom!), dayOf(prev.rentalTo!))
    const lines: RentalLineInput[] = prev.items.flatMap((item) => {
        const assetIds = item.units.map((u) => u.assetId).filter((id) => out.has(id))
        if (!assetIds.length) return []
        const rate = Number(item.unitPrice)
        const taxRate = Number(item.cgstRate ?? 0) + Number(item.sgstRate ?? 0) + Number(item.igstRate ?? 0) + Number(item.vatRate ?? 0)
        const parts = rentalLineParts(item.description)
        return [{
            model: { assetName: parts.name },
            name: parts.name,
            description: parts.details,
            quantity: assetIds.length,
            // Custom periods keep their length and the per-day rate printed on the line (else the period price over its days)
            // The period line is the last match: a typed description may contain the same words
            rate: kind === "CUSTOM" ? Number([...item.description.matchAll(/ at ([\d.]+) a day\)/g)].at(-1)?.[1] ?? rate / days) : rate,
            taxRate,
            assetIds,
        }]
    })
    if (!lines.length) throw new Error("All units of this rental have come back")
    const termsDays = Math.round((prev.dueDate.getTime() - prev.invoiceDate.getTime()) / 86_400_000)
    return saveRentalInvoice(tenantId, {
        contactId: prev.contactId,
        invoiceDate,
        paymentTerms: prev.paymentTerms as PaymentTerms | null,
        dueDate: dayOf(new Date(new Date(`${invoiceDate}T00:00:00Z`).getTime() + termsDays * 86_400_000)),
        period: { kind, from: next.from, to: next.to },
        lines,
        notes: prev.notes,
        terms: prev.terms,
        issue: false,
        prevInvoiceId: prev.id,
    })
}

export interface ReturnInput {
    returnDate: string
    units: { assetId: string; condition: "EXCELLENT" | "GOOD" | "FAIR" | "DAMAGED" | "UNDER_MAINTENANCE"; notes?: string; lateFee?: number; damageFee?: number }[]
}

/**
 * Units come back (all from one customer): each hire is closed, the unit is free again (or in
 * maintenance when damaged) and back in stock. Late and damage fees become one charges invoice
 * (kind RENTAL_CHARGES, rental series), taxed like the rental: 18% GST with SAC 9973 in India
 * (owner decision 2026-12-07), the business's own rate elsewhere.
 */
export async function receiveRentalUnits(tenantId: string, input: ReturnInput): Promise<{ returned: number; chargesInvoiceId: string | null }> {
    if (!input.units.length) throw new Error("Choose the units coming back")
    if (new Set(input.units.map((u) => u.assetId)).size !== input.units.length) throw new Error("A unit is listed twice")
    for (const u of input.units) if (!((u.lateFee ?? 0) >= 0) || !((u.damageFee ?? 0) >= 0)) throw new Error("Fees can't be negative")
    if (!isDay(input.returnDate)) throw new Error("Choose the return date")
    const returnedAt = new Date(`${input.returnDate}T00:00:00Z`)

    const hires = await prisma.rentalHire.findMany({
        where: { tenantId, assetId: { in: input.units.map((u) => u.assetId) }, returnedAt: null },
        select: { id: true, assetId: true, contactId: true, outDate: true, outInvoice: { select: { invoiceNumber: true } }, asset: { select: UNIT } },
    })
    if (hires.length !== input.units.length) throw new Error("A unit isn't out on rent")
    const early = hires.find((h) => returnedAt < h.outDate)
    if (early) throw new Error(`${early.asset.serialNumber ?? early.asset.assetCode} went out on ${dayOf(early.outDate)}: it can't come back before that`)
    const contactId = hires[0].contactId
    if (hires.some((h) => h.contactId !== contactId)) throw new Error("Receive one customer's units at a time")
    const hireOf = new Map(hires.map((h) => [h.assetId, h]))

    const fees = input.units.flatMap((u) => {
        const unit = hireOf.get(u.assetId)!.asset
        const label = `${unit.name} (${unit.serialNumber ? `S/N ${unit.serialNumber}` : unit.assetCode})`
        return [
            ...((u.lateFee ?? 0) > 0 ? [{ description: `Late return fee: ${label}`, amount: roundMoney(u.lateFee!) }] : []),
            ...((u.damageFee ?? 0) > 0 ? [{ description: `Damage charge: ${label}${u.notes?.trim() ? `. ${u.notes.trim()}` : ""}`, amount: roundMoney(u.damageFee!) }] : []),
        ]
    })
    let charges: { built: Awaited<ReturnType<typeof buildInvoiceLines>>; contact: { displayName: string; email: string | null; phone: string | null; gstin: string | null; billingAddress: unknown } } | null = null
    if (fees.length) {
        await assertOpenPeriod(tenantId, returnedAt)
        const limit = await planLimitError(tenantId, "invoicesPerMonth")
        if (limit) throw new Error(limit)
        const contact = (await prisma.contact.findFirst({ where: { id: contactId, tenantId }, select: { displayName: true, email: true, phone: true, gstin: true, billingAddress: true } }))!
        const india = (await getTenantTaxContext(tenantId)).regime.mode === "IN_GST"
        const built = await buildInvoiceLines(tenantId, fees.map((f) => ({ description: f.description, hsnSacCode: india ? "9973" : null, quantity: 1, unitPrice: f.amount })), contactPlaceOfSupply(contact))
        charges = { built, contact }
    }

    const receive = (chargesNumber: string | null) => prisma.$transaction(async (tx: Tx) => {
        let chargesId: string | null = null
        if (charges && chargesNumber) {
            const c = charges
            const inv = await tx.invoice.create({
                data: {
                    tenantId, contactId, invoiceNumber: chargesNumber, type: "TAX_INVOICE", kind: "RENTAL_CHARGES", status: "SENT",
                    invoiceDate: returnedAt, dueDate: returnedAt,
                    billTo: { name: c.contact.displayName, email: c.contact.email, phone: c.contact.phone, address: (c.contact.billingAddress ?? null) as Prisma.InputJsonValue, gstin: c.contact.gstin },
                    placeOfSupply: contactPlaceOfSupply(c.contact),
                    subtotal: c.built.subtotal, taxAmount: c.built.taxAmount, discount: c.built.discount, total: c.built.total, currencyCode: c.built.currencyCode,
                    items: { create: c.built.items },
                },
                select: { id: true, invoiceNumber: true, total: true },
            })
            chargesId = inv.id
            await recordContactTransaction(tenantId, { contactId, type: "INVOICE", amount: Number(inv.total), currencyCode: c.built.currencyCode, referenceId: inv.id, description: `Rental charges ${inv.invoiceNumber}`, date: returnedAt }, tx)
            await syncLedgerIn(tx, tenantId, { kind: "invoice", id: inv.id })
        }
        for (const u of input.units) {
            const hire = hireOf.get(u.assetId)!
            // Closed once: a second return of the same unit at the same moment finds nothing open
            const closed = await tx.rentalHire.updateMany({
                where: { id: hire.id, returnedAt: null },
                data: { returnedAt, returnCondition: u.condition, returnNotes: u.notes?.trim() || null, chargesInvoiceId: chargesId },
            })
            if (closed.count !== 1) throw new Error(`${hire.asset.serialNumber ?? hire.asset.assetCode} has already come back`)
            await tx.rentalAsset.update({
                where: { id: u.assetId, tenantId },
                data: { status: u.condition === "DAMAGED" || u.condition === "UNDER_MAINTENANCE" ? "MAINTENANCE" : "AVAILABLE", condition: u.condition },
            })
            await moveRentalStock(tx, tenantId, hire.asset, hire.outInvoice.invoiceNumber, "back")
        }
        return chargesId
    }, { timeout: 60_000, maxWait: 15_000 })
    const chargesInvoiceId = charges ? await withNextRentalNumber(tenantId, receive) : await receive(null)
    if (chargesInvoiceId && charges) {
        const c = charges
        fireWorkflowEvent(tenantId, "INVOICE_CREATED", { total: c.built.total, customerName: c.contact.displayName, status: "SENT" }, chargesInvoiceId)
    }
    return { returned: input.units.length, chargesInvoiceId }
}

/**
 * Cancels an issued rental or charges invoice entered by mistake: no payment may be on it and no
 * later period billed from it, and (for a rental) none of its units may have come back yet. Units
 * it sent out are free and back in stock; a next-period invoice gives the hires their earlier
 * paid-until date back. The customer statement entry goes and the journal is voided.
 */
export async function cancelRentalInvoice(tenantId: string, id: string): Promise<void> {
    const inv = await prisma.invoice.findFirst({
        where: { id, tenantId, kind: { in: ["RENTAL", "RENTAL_CHARGES"] } },
        select: { id: true, kind: true, status: true, invoiceNumber: true, invoiceDate: true, rentalFrom: true, rentalTo: true, rentalPrevInvoiceId: true },
    })
    if (!inv) throw new Error("Rental invoice not found")
    if (inv.status === "DRAFT") throw new Error("A draft isn't issued: delete it instead")
    if (inv.status === "CANCELLED") throw new Error("This rental invoice is already cancelled")
    if (await prisma.payment.count({ where: { tenantId, invoiceId: id } })) throw new Error("Remove the payments and credits on this invoice first")
    if (await prisma.invoice.count({ where: { tenantId, rentalPrevInvoiceId: id, status: { not: "CANCELLED" } } })) throw new Error("Cancel or delete the next period's invoice first")
    await assertOpenPeriod(tenantId, inv.invoiceDate)

    await prisma.$transaction(async (tx: Tx) => {
        const { count } = await tx.invoice.updateMany({ where: { id, tenantId, status: { notIn: ["DRAFT", "CANCELLED"] } }, data: { status: "CANCELLED" } })
        if (count !== 1) throw new Error("This rental invoice is already cancelled")
        if (inv.kind === "RENTAL_CHARGES") {
            await tx.rentalHire.updateMany({ where: { tenantId, chargesInvoiceId: id }, data: { chargesInvoiceId: null } })
        } else if (inv.rentalPrevInvoiceId) {
            // Hires paid by this period go back to the end of the period before
            await tx.rentalHire.updateMany({
                where: { tenantId, returnedAt: null, paidUntil: inv.rentalTo!, asset: { lineUnits: { some: { invoiceItem: { invoiceId: id } } } } },
                data: { paidUntil: new Date(`${addDays(dayOf(inv.rentalFrom!), -1)}T00:00:00Z`) },
            })
        } else {
            const hires = await tx.rentalHire.findMany({ where: { tenantId, outInvoiceId: id }, select: { id: true, returnedAt: true, asset: { select: UNIT } } })
            if (hires.some((h) => h.returnedAt)) throw new Error("Units of this rental have already come back, so it can't be cancelled")
            for (const h of hires) {
                await tx.rentalAsset.updateMany({ where: { id: h.asset.id, tenantId, status: "RENTED" }, data: { status: "AVAILABLE" } })
                await moveRentalStock(tx, tenantId, h.asset, inv.invoiceNumber, "back")
            }
            await tx.rentalHire.deleteMany({ where: { tenantId, outInvoiceId: id } })
        }
        // Its statement entry goes, as when an invoice is deleted
        const entries = await tx.ledgerEntry.findMany({ where: { tenantId, referenceId: id } })
        for (const e of entries) await tx.contact.update({ where: { id: e.contactId, tenantId }, data: { balance: { decrement: e.amount } } })
        if (entries.length) await tx.ledgerEntry.deleteMany({ where: { tenantId, id: { in: entries.map((e) => e.id) } } })
        await syncLedgerIn(tx, tenantId, { kind: "invoice", id })
    }, { timeout: 60_000, maxWait: 15_000 })
}

/** One choice in the form's "What to rent": a model number, one inventory item, or rental units with the same name */
export interface RentalOption {
    key: string
    model: RentalModel
    label: string
    /** Model number, shown next to the name */
    detail: string | null
    /** The item's own description, filled into the line (shared by every item of a model, else none) */
    description: string | null
    free: number
}

/**
 * What can be rented and how many units are free now: free rental units plus pieces in stock that
 * aren't units yet (what `pickUnits` can still make). Items sharing a model number are one choice.
 */
export async function rentalOptions(tenantId: string): Promise<RentalOption[]> {
    const [items, units] = await Promise.all([
        prisma.product.findMany({ where: { tenantId, type: "PRODUCT", isActive: true }, select: { id: true, name: true, modelNo: true, stockQty: true, description: true } }),
        prisma.rentalAsset.findMany({ where: { tenantId, status: { not: "RETIRED" } }, select: { productId: true, name: true, status: true } }),
    ])
    const freeOf = new Map<string, number>()
    const heldOf = new Map<string, number>() // units still in stock (free or in maintenance)
    const loose = new Map<string, { label: string; free: number }>()
    for (const u of units) {
        if (u.productId) {
            if (u.status === "AVAILABLE") freeOf.set(u.productId, (freeOf.get(u.productId) ?? 0) + 1)
            if (u.status !== "RENTED") heldOf.set(u.productId, (heldOf.get(u.productId) ?? 0) + 1)
        } else {
            const k = u.name.trim().toLowerCase()
            const o = loose.get(k) ?? { label: u.name.trim(), free: 0 }
            if (u.status === "AVAILABLE") o.free++
            loose.set(k, o)
        }
    }
    const freeItem = (i: (typeof items)[number]) => (freeOf.get(i.id) ?? 0) + Math.max(0, Math.floor(Number(i.stockQty)) - (heldOf.get(i.id) ?? 0))
    const byModel = new Map<string, { names: Set<string>; descriptions: Set<string>; modelNo: string; free: number }>()
    const text = (d: string | null) => d?.trim() || ""
    const options: RentalOption[] = []
    for (const i of items) {
        const m = i.modelNo?.trim()
        if (m) {
            const g = byModel.get(m.toLowerCase()) ?? { names: new Set<string>(), descriptions: new Set<string>(), modelNo: m, free: 0 }
            g.names.add(i.name)
            g.descriptions.add(text(i.description))
            g.free += freeItem(i)
            byModel.set(m.toLowerCase(), g)
        } else {
            options.push({ key: `item:${i.id}`, model: { productId: i.id }, label: i.name, detail: null, description: text(i.description) || null, free: freeItem(i) })
        }
    }
    for (const [k, g] of byModel) {
        options.push({ key: `model:${k}`, model: { modelNo: g.modelNo }, label: g.names.size === 1 ? [...g.names][0] : g.modelNo, detail: g.modelNo, description: g.descriptions.size === 1 ? [...g.descriptions][0] || null : null, free: g.free })
    }
    for (const [k, o] of loose) options.push({ key: `unit:${k}`, model: { assetName: o.label }, label: o.label, detail: null, description: null, free: o.free })
    return options.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }))
}
