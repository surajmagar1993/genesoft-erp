"use server"

import { revalidatePath } from "next/cache"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { assertPlanFeature } from "@/lib/plan-limits"
import { safeAction } from "@/lib/safe-action"
import { nextInvoiceNumber } from "@/lib/invoice-number"
import { parsePaymentTerms } from "@/lib/payment-terms"
import { isRecordId, isUuid } from "@/lib/utils"
import { prisma } from "@/lib/prisma"
import { logTenantAudit } from "@/lib/tenant-audit"
import { dayOf, isDay } from "@/lib/rental-period"
import { addressLines } from "@/lib/invoice-standard"
import { isOwnStorageUrl } from "@/lib/storage"
import { invoicesByHireState, unitsOnHire } from "@/lib/rental-on-hire"
import { rentalCustomer, rentalCustomers } from "@/lib/rental-customers"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { businessToday } from "@/lib/attendance"
import { billNextPeriod, cancelRentalInvoice, receiveRentalUnits, type ReturnInput, previewRentalUnits, rentalOptions, saveRentalInvoice, type RentalInvoiceInput, type RentalLineInput, type RentalModel } from "@/lib/rental-invoices"

/** Rental invoices (RENTAL_INVOICES_PLAN.md Step 2): the form's data, unit preview and save. Sales module, Rentals plan part. */
const MODULE = "sales" as const

const MAX_LINES = 100
const MAX_UNITS = 500
const MAX_DESCRIPTION = 1000

/** A line from the browser, checked field by field (never trusted as typed) */
function cleanLines(raw: unknown): RentalLineInput[] {
    if (!Array.isArray(raw) || !raw.length) throw new Error("Add at least one item to rent")
    if (raw.length > MAX_LINES) throw new Error(`At most ${MAX_LINES} lines on one rental invoice`)
    let units = 0
    const lines = raw.map((r): RentalLineInput => {
        const l = (r ?? {}) as Record<string, unknown>
        const m = (l.model ?? {}) as Record<string, unknown>
        const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "")
        let model: RentalModel
        if (typeof m.productId === "string" && isUuid(m.productId)) model = { productId: m.productId }
        else if (text(m.modelNo)) model = { modelNo: text(m.modelNo) }
        else if (text(m.assetName)) model = { assetName: text(m.assetName) }
        else throw new Error("Choose what to rent on each line")
        const quantity = Number(l.quantity)
        const rate = Number(l.rate)
        const taxRate = l.taxRate === undefined || l.taxRate === null || l.taxRate === "" ? undefined : Number(l.taxRate)
        if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Each line needs a whole number of units, 1 or more")
        if (!Number.isFinite(rate) || rate < 0) throw new Error("Enter a rate of 0 or more on each line")
        if (taxRate !== undefined && (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100)) throw new Error("A tax rate is between 0 and 100")
        units += quantity
        const serials = Array.isArray(l.serials) ? [...new Set(l.serials.map(text).filter(Boolean))] : []
        if (serials.length > quantity) throw new Error(`More serial numbers than units (${quantity}) on a line`)
        const description = typeof l.description === "string" ? l.description.replace(/\r/g, "").trim().slice(0, MAX_DESCRIPTION) : ""
        return { model, name: text(l.name) || undefined, description: description || undefined, quantity, rate, taxRate, serials }
    })
    if (units > MAX_UNITS) throw new Error(`At most ${MAX_UNITS} units on one rental invoice`)
    return lines
}

async function _getRentalInvoiceFormData() {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    const [options, nextNumber, { today }] = await Promise.all([rentalOptions(tenantId), nextInvoiceNumber(tenantId, "RENTAL"), businessToday(tenantId)])
    return { options, nextNumber, today }
}
export async function getRentalInvoiceFormData() {
    return safeAction(() => _getRentalInvoiceFormData())
}

async function _previewRentalInvoiceUnits(lines: unknown) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    return previewRentalUnits(tenantId, cleanLines(lines))
}
export async function previewRentalInvoiceUnits(...args: Parameters<typeof _previewRentalInvoiceUnits>) {
    return safeAction(() => _previewRentalInvoiceUnits(...args))
}

export interface RentalInvoicePayload {
    contactId: string
    invoiceDate: string
    paymentTerms: string
    dueDate?: string
    period: { kind: string; from: string; to?: string }
    lines: unknown[]
    notes?: string
    terms?: string
    issue: boolean
}

async function _createRentalInvoice(raw: RentalInvoicePayload) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!raw || typeof raw.contactId !== "string" || !isUuid(raw.contactId)) throw new Error("Choose a customer")
    const kind = raw.period?.kind
    if (kind !== "MONTH" && kind !== "WEEK" && kind !== "CUSTOM") throw new Error("Choose how the rental is billed: month, week or custom")
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
    const input: RentalInvoiceInput = {
        contactId: raw.contactId,
        invoiceDate: str(raw.invoiceDate, 10),
        paymentTerms: parsePaymentTerms(raw.paymentTerms),
        dueDate: str(raw.dueDate, 10) || undefined,
        period: { kind, from: str(raw.period.from, 10), to: str(raw.period.to, 10) || undefined },
        lines: cleanLines(raw.lines),
        notes: str(raw.notes, 4000) || null,
        terms: str(raw.terms, 4000) || null,
        issue: raw.issue === true,
    }
    const productIds = input.lines.flatMap((l) => ("productId" in l.model ? [l.model.productId] : []))
    await assertTenantRefs(tenantId, { contact: input.contactId, product: productIds })
    const saved = await saveRentalInvoice(tenantId, input)
    revalidatePath("/sales/invoices")
    revalidatePath("/sales/rental")
    return saved
}
export async function createRentalInvoice(...args: Parameters<typeof _createRentalInvoice>) {
    return safeAction(() => _createRentalInvoice(...args))
}

/** Units out on rent now, each with the invoice covering its period, and the business's today (Units on rent) */
async function _getUnitsOnRent() {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    const [units, { today }] = await Promise.all([unitsOnHire(tenantId), businessToday(tenantId)])
    return { units, today }
}
export async function getUnitsOnRent() {
    return safeAction(() => _getUnitsOnRent())
}

/** Rentals → Rental customers: everyone with a rental invoice */
export async function getRentalCustomers() {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    return rentalCustomers(tenantId)
}

/** One rental customer's units on rent, rental invoices and returns (null if none) */
export async function getRentalCustomer(contactId: string) {
    if (!isUuid(contactId)) return null
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    const [detail, { today }] = await Promise.all([rentalCustomer(tenantId, contactId), businessToday(tenantId)])
    return detail ? { ...detail, today } : null
}

/** Rental invoice ids for the list's On rent / Due back / Overdue return views */
export async function getRentalHireViews() {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    const [units, { today }] = await Promise.all([unitsOnHire(tenantId), businessToday(tenantId)])
    return invoicesByHireState(units, today)
}

export interface RentalInvoiceUnit {
    assetId: string
    label: string
    name: string
    /** out: with the customer; back: returned; waiting: not sent out yet (draft) */
    state: "out" | "back" | "waiting"
    paidUntil: string | null
    returnedOn: string | null
}

/** The units on one rental invoice and where each is now, with what can be done next (rental invoice view) */
async function _getRentalInvoiceUnits(invoiceId: string) {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!isRecordId(invoiceId)) throw new Error("Rental invoice not found")
    const inv = await prisma.invoice.findFirst({
        where: { id: invoiceId, tenantId, kind: "RENTAL" },
        select: { id: true, status: true, contactId: true, rentalTo: true, items: { select: { units: { select: { assetId: true, serialNumber: true, assetCode: true, asset: { select: { name: true } } } } } } },
    })
    if (!inv) return null
    const lineUnits = inv.items.flatMap((i) => i.units)
    const [hires, next] = await Promise.all([
        prisma.rentalHire.findMany({
            where: { tenantId, assetId: { in: lineUnits.map((u) => u.assetId) }, contactId: inv.contactId },
            orderBy: { outDate: "desc" },
            select: { assetId: true, outDate: true, paidUntil: true, returnedAt: true },
        }),
        prisma.invoice.findFirst({ where: { tenantId, rentalPrevInvoiceId: inv.id, status: { not: "CANCELLED" } }, select: { id: true, invoiceNumber: true, status: true } }),
    ])
    const issued = inv.status !== "DRAFT" && inv.status !== "CANCELLED"
    const end = inv.rentalTo ? dayOf(inv.rentalTo) : null
    const units: RentalInvoiceUnit[] = lineUnits.map((u) => {
        // The customer's latest hire of this unit that started on or before this period's end
        const hire = hires.find((h) => h.assetId === u.assetId && (!end || dayOf(h.outDate) <= end))
        const base = { assetId: u.assetId, label: u.serialNumber ? `S/N ${u.serialNumber}` : u.assetCode, name: u.asset.name }
        if (!issued || !hire) return { ...base, state: "waiting" as const, paidUntil: null, returnedOn: null }
        if (hire.returnedAt) return { ...base, state: "back" as const, paidUntil: dayOf(hire.paidUntil), returnedOn: dayOf(hire.returnedAt) }
        return { ...base, state: "out" as const, paidUntil: dayOf(hire.paidUntil), returnedOn: null }
    })
    units.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }))
    // Next period: units still out and paid up to this period's end, none billed after it yet
    const canBillNext = issued && !next && units.some((u) => u.state === "out" && u.paidUntil === end)
    return { units, next, canBillNext, canCancel: issued && !next }
}
export interface DeliveryNote {
    invoiceNumber: string
    from: string
    to: string
    business: { name: string; logo: string | null; lines: string[]; contact: string }
    customer: { name: string; lines: string[] }
    units: { name: string; serialNumber: string | null; assetCode: string }[]
}

/** A delivery note for an issued rental invoice: the units and serials it sends out, for the customer to sign (Step 7) */
async function _getDeliveryNote(invoiceId: string): Promise<DeliveryNote | null> {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!isRecordId(invoiceId)) return null
    const [inv, t] = await Promise.all([
        prisma.invoice.findFirst({
            where: { id: invoiceId, tenantId, kind: "RENTAL", status: { notIn: ["DRAFT", "CANCELLED"] } },
            select: {
                invoiceNumber: true, rentalFrom: true, rentalTo: true,
                contact: { select: { displayName: true, billingAddress: true, shippingAddress: true } },
                items: { orderBy: { id: "asc" }, select: { units: { select: { serialNumber: true, assetCode: true, asset: { select: { name: true } } } } } },
            },
        }),
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, logoUrl: true, address: true, phone: true, email: true } }),
    ])
    if (!inv || !t) return null
    const shipTo = addressLines(inv.contact.shippingAddress as never)
    return {
        invoiceNumber: inv.invoiceNumber,
        from: dayOf(inv.rentalFrom!),
        to: dayOf(inv.rentalTo!),
        business: {
            name: t.name,
            logo: t.logoUrl && isOwnStorageUrl(t.logoUrl, "tenant-logos") ? t.logoUrl : null,
            lines: addressLines(t.address as never),
            contact: [t.phone, t.email].filter(Boolean).join(" · "),
        },
        customer: { name: inv.contact.displayName, lines: shipTo.length ? shipTo : addressLines(inv.contact.billingAddress as never) },
        units: inv.items.flatMap((i) => i.units.map((u) => ({ name: u.asset.name, serialNumber: u.serialNumber, assetCode: u.assetCode })).sort((a, b) => (a.serialNumber ?? a.assetCode).localeCompare(b.serialNumber ?? b.assetCode, "en", { numeric: true }))),
    }
}
export async function getDeliveryNote(...args: Parameters<typeof _getDeliveryNote>) {
    return safeAction(() => _getDeliveryNote(...args))
}

export async function getRentalInvoiceUnits(...args: Parameters<typeof _getRentalInvoiceUnits>) {
    return safeAction(() => _getRentalInvoiceUnits(...args))
}

/** Bill next period: a draft rental invoice for the units still out, dated the business's today */
async function _billRentalNextPeriod(invoiceId: string) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!isRecordId(invoiceId)) throw new Error("Rental invoice not found")
    const { today } = await businessToday(tenantId)
    const saved = await billNextPeriod(tenantId, invoiceId, today)
    revalidatePath("/sales/rental")
    revalidatePath("/sales/invoices")
    return saved
}
export async function billRentalNextPeriod(...args: Parameters<typeof _billRentalNextPeriod>) {
    return safeAction(() => _billRentalNextPeriod(...args))
}

/** Cancels an issued rental or charges invoice entered by mistake (managers; logged) */
async function _cancelRentalInvoiceById(invoiceId: string) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!isRecordId(invoiceId)) throw new Error("Rental invoice not found")
    await cancelRentalInvoice(tenantId, invoiceId)
    const inv = await prisma.invoice.findFirst({ where: { id: invoiceId, tenantId }, select: { invoiceNumber: true } })
    await logTenantAudit(tenantId, "RENTAL_INVOICE_CANCELLED", { target: { type: "invoice", id: invoiceId }, metadata: { invoiceNumber: inv?.invoiceNumber } })
    revalidatePath("/sales/rental")
    revalidatePath("/sales/invoices")
    return { done: true }
}
export async function cancelRentalInvoiceById(...args: Parameters<typeof _cancelRentalInvoiceById>) {
    return safeAction(() => _cancelRentalInvoiceById(...args))
}

const CONDITIONS = ["EXCELLENT", "GOOD", "FAIR", "DAMAGED", "UNDER_MAINTENANCE"] as const
const MAX_FEE = 100_000_000

/**
 * Receive units back (Step 5): several units of one customer at once, a condition for each, late and
 * damage fees on one charges invoice. The return day can't be after the business's today.
 */
async function _receiveUnitsBack(raw: { returnDate: string; units: unknown[] }) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    const returnDate = typeof raw?.returnDate === "string" ? raw.returnDate.trim() : ""
    if (!isDay(returnDate)) throw new Error("Choose the return date")
    const { today } = await businessToday(tenantId)
    if (returnDate > today) throw new Error("The return date can't be in the future")
    if (!Array.isArray(raw.units) || !raw.units.length) throw new Error("Choose the units coming back")
    if (raw.units.length > 500) throw new Error("At most 500 units at a time")
    const fee = (v: unknown) => {
        if (v === undefined || v === null || v === "") return undefined
        const n = Number(v)
        if (!Number.isFinite(n) || n < 0 || n > MAX_FEE) throw new Error("Enter fees of 0 or more")
        return n
    }
    const units: ReturnInput["units"] = raw.units.map((r) => {
        const u = (r ?? {}) as Record<string, unknown>
        if (typeof u.assetId !== "string" || !isUuid(u.assetId)) throw new Error("A unit wasn't found")
        const condition = CONDITIONS.find((c) => c === u.condition)
        if (!condition) throw new Error("Choose the condition of each unit")
        const notes = typeof u.notes === "string" ? u.notes.trim().slice(0, 500) : ""
        return { assetId: u.assetId, condition, notes: notes || undefined, lateFee: fee(u.lateFee), damageFee: fee(u.damageFee) }
    })
    const done = await receiveRentalUnits(tenantId, { returnDate, units })
    revalidatePath("/sales/rental")
    revalidatePath("/sales/invoices")
    return done
}
export async function receiveUnitsBack(...args: Parameters<typeof _receiveUnitsBack>) {
    return safeAction(() => _receiveUnitsBack(...args))
}
