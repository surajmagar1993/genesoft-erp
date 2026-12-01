import { prisma } from "@/lib/prisma"
import { roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { tenantTimeZone } from "@/lib/timezone"
import { ageingBuckets, bucketIndex, daysBetween, docDay, widenedRange, type AgeingStep } from "@/lib/ageing"

/**
 * What customers owe (invoices) or what the business owes suppliers (bills), document by document, as of a
 * calendar day (Phase 4). One source for the ageing reports, customer/vendor balances and the Receivables and
 * Payables pages, so their totals agree:
 * - issued documents only (no drafts, proformas, cancelled or void), dated on or before the day (the business's
 *   own calendar day, `docDay`); from today on, a document marked Paid counts as settled even without payment
 *   rows (for a past day the status then isn't known, so payments decide);
 * - balance = total − payments dated on or before the day (credit-note applications are payments);
 * - in the business's currency at each document's locked rate (today's rate when none was locked);
 *   a document whose rate can't be found is left out and counted in `unconverted`.
 */
export interface OpenDocument {
    id: string
    number: string
    contactId: string
    /** The customer (invoices) or the vendor (bills) */
    party: string
    date: string
    due: string
    /** Days past the due date on the as-of day (≤ 0: not due yet) */
    daysPastDue: number
    currency: string
    /** In the document's own currency */
    balanceForeign: number
    /** In the business's currency */
    balance: number
}
/** Kept for the receivables callers */
export type OpenInvoice = OpenDocument

interface RawDocument {
    id: string
    number: string
    contactId: string
    party: string
    date: Date
    due: Date | null
    total: unknown
    paid: boolean
    currency: string
    rate: unknown
    payments: { amount: unknown; paymentDate: Date }[]
}

async function openAsOf(tenantId: string, asOf: string, load: (window: { lte: Date }, skipPaid: boolean) => Promise<RawDocument[]>) {
    const window = widenedRange(null, asOf)
    const timeZone = await tenantTimeZone(tenantId)
    // Today or later: a document marked Paid is settled, so it needn't even be read (the page stays fast as history grows)
    const current = asOf >= docDay(new Date(), timeZone)
    const [tenant, docs] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
        load(window as { lte: Date }, current),
    ])
    const base = tenant?.currencyCode ?? ""
    const liveRates = new Map<string, Promise<number | null>>()
    const rows: OpenDocument[] = []
    const unconvertedIds: string[] = []
    for (const d of docs) {
        const date = docDay(d.date, timeZone)
        if (date > asOf) continue
        const paid = d.payments.filter((p) => docDay(p.paymentDate, timeZone) <= asOf).reduce((s, p) => s + Number(p.amount), 0)
        // Marked Paid with no (or too few) payment rows, e.g. an auto-approved recurring invoice: settled
        if (current && d.paid && paid < Number(d.total)) continue
        const balanceForeign = roundMoney(Number(d.total) - paid)
        if (balanceForeign <= 0) continue
        let rate: number | null
        if (d.currency === base || d.rate != null) rate = await toBaseRate(d.currency, base, d.rate)
        else {
            if (!liveRates.has(d.currency)) liveRates.set(d.currency, toBaseRate(d.currency, base, null))
            rate = await liveRates.get(d.currency)!
        }
        if (rate === null) {
            unconvertedIds.push(d.id)
            continue
        }
        const due = d.due ? docDay(d.due, timeZone) : date // no due date = due on the document date
        rows.push({
            id: d.id, number: d.number, contactId: d.contactId, party: d.party, date, due, daysPastDue: daysBetween(due, asOf),
            currency: d.currency, balanceForeign, balance: roundMoney(balanceForeign * rate),
        })
    }
    rows.sort((a, b) => a.due.localeCompare(b.due) || a.date.localeCompare(b.date) || a.number.localeCompare(b.number))
    return { rows, base, unconverted: unconvertedIds.length, unconvertedIds }
}

/** Unpaid customer invoices as of a day */
export function openInvoicesAsOf(tenantId: string, asOf: string) {
    return openAsOf(tenantId, asOf, async (window, skipPaid) =>
        (await prisma.invoice.findMany({
            where: { tenantId, type: { not: "PROFORMA" }, status: { notIn: skipPaid ? ["DRAFT", "CANCELLED", "PAID"] : ["DRAFT", "CANCELLED"] }, invoiceDate: window },
            select: {
                id: true, invoiceNumber: true, invoiceDate: true, dueDate: true, total: true, status: true, currencyCode: true, exchangeRate: true, contactId: true,
                contact: { select: { displayName: true } },
                payments: { where: { tenantId, paymentDate: window }, select: { amount: true, paymentDate: true } },
            },
        })).map((i) => ({
            id: i.id, number: i.invoiceNumber, contactId: i.contactId, party: i.contact?.displayName || "Customer", date: i.invoiceDate, due: i.dueDate,
            total: i.total, paid: i.status === "PAID", currency: i.currencyCode, rate: i.exchangeRate, payments: i.payments,
        })),
    )
}

/** Unpaid supplier bills as of a day */
export function openBillsAsOf(tenantId: string, asOf: string) {
    return openAsOf(tenantId, asOf, async (window, skipPaid) =>
        (await prisma.bill.findMany({
            where: { tenantId, status: { notIn: skipPaid ? ["DRAFT", "VOID", "PAID"] : ["DRAFT", "VOID"] }, billDate: window },
            select: {
                id: true, billNumber: true, billDate: true, dueDate: true, total: true, status: true, currencyCode: true, exchangeRate: true, contactId: true,
                contact: { select: { displayName: true } },
                payments: { where: { tenantId, paymentDate: window }, select: { amount: true, paymentDate: true } },
            },
        })).map((b) => ({
            id: b.id, number: b.billNumber, contactId: b.contactId, party: b.contact?.displayName || "Vendor", date: b.billDate, due: b.dueDate,
            total: b.total, paid: b.status === "PAID", currency: b.currencyCode, rate: b.exchangeRate, payments: b.payments,
        })),
    )
}

export interface AgeingSummaryRow {
    contactId: string
    party: string
    buckets: number[]
    total: number
}

/** One row per customer or vendor with the five ageing columns, largest balance first, plus the column totals */
export function ageingByParty(rows: OpenDocument[], step: AgeingStep): { labels: string[]; rows: AgeingSummaryRow[]; totals: number[]; total: number } {
    const map = new Map<string, AgeingSummaryRow>()
    for (const r of rows) {
        const row = map.get(r.contactId) ?? { contactId: r.contactId, party: r.party, buckets: [0, 0, 0, 0, 0], total: 0 }
        row.buckets[bucketIndex(r.daysPastDue, step)] += r.balance
        row.total += r.balance
        map.set(r.contactId, row)
    }
    const out = [...map.values()].map((r) => ({ ...r, buckets: r.buckets.map(roundMoney), total: roundMoney(r.total) })).sort((a, b) => b.total - a.total)
    const totals = [0, 1, 2, 3, 4].map((i) => roundMoney(out.reduce((s, r) => s + r.buckets[i], 0)))
    return { labels: ageingBuckets(step), rows: out, totals, total: roundMoney(out.reduce((s, r) => s + r.total, 0)) }
}
