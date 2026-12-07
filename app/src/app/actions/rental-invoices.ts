"use server"

import { revalidatePath } from "next/cache"
import { getTenantId, getTenantWriterId } from "@/lib/get-tenant-id"
import { assertPlanFeature } from "@/lib/plan-limits"
import { safeAction } from "@/lib/safe-action"
import { nextInvoiceNumber } from "@/lib/invoice-number"
import { parsePaymentTerms } from "@/lib/payment-terms"
import { isUuid } from "@/lib/utils"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { businessToday } from "@/lib/attendance"
import { previewRentalUnits, rentalOptions, saveRentalInvoice, type RentalInvoiceInput, type RentalLineInput, type RentalModel } from "@/lib/rental-invoices"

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
