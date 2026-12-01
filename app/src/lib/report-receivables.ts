import { prisma } from "@/lib/prisma"
import { roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { tenantTimeZone } from "@/lib/timezone"
import { ageingBuckets, bucketIndex, daysBetween, docDay, widenedRange, type AgeingStep } from "@/lib/ageing"

/**
 * What customers owe, invoice by invoice, as of a calendar day (Phase 4). One source for the AR ageing
 * reports, customer balances and the Receivables page, so their totals agree:
 * - issued tax invoices only (no drafts, proformas or cancelled), dated on or before the day (the business's own
 *   calendar day, `docDay`); an invoice marked Paid counts as settled even without payment rows;
 * - balance = total − payments dated on or before the day (credit-note applications are payments);
 * - in the business's currency at each invoice's locked rate (today's rate when none was locked);
 *   an invoice whose rate can't be found is left out and counted in `unconverted`.
 */
export interface OpenInvoice {
    id: string
    number: string
    contactId: string
    customer: string
    date: string
    due: string
    /** Days past the due date on the as-of day (≤ 0: not due yet) */
    daysPastDue: number
    currency: string
    /** In the invoice's own currency */
    balanceForeign: number
    /** In the business's currency */
    balance: number
}

export async function openInvoicesAsOf(tenantId: string, asOf: string): Promise<{ rows: OpenInvoice[]; base: string; unconverted: number }> {
    const window = widenedRange(null, asOf)
    const [tenant, invoices, timeZone] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
        prisma.invoice.findMany({
            where: { tenantId, type: { not: "PROFORMA" }, status: { notIn: ["DRAFT", "CANCELLED"] }, invoiceDate: window },
            select: {
                id: true, invoiceNumber: true, invoiceDate: true, dueDate: true, total: true, status: true, currencyCode: true, exchangeRate: true, contactId: true,
                contact: { select: { displayName: true } },
                payments: { where: { tenantId, paymentDate: window }, select: { amount: true, paymentDate: true } },
            },
            orderBy: [{ dueDate: "asc" }, { invoiceDate: "asc" }],
        }),
        tenantTimeZone(tenantId),
    ])
    const base = tenant?.currencyCode ?? ""
    const liveRates = new Map<string, Promise<number | null>>()
    const rows: OpenInvoice[] = []
    let unconverted = 0
    for (const inv of invoices) {
        const date = docDay(inv.invoiceDate, timeZone)
        if (date > asOf) continue
        const paid = inv.payments.filter((p) => docDay(p.paymentDate, timeZone) <= asOf).reduce((s, p) => s + Number(p.amount), 0)
        // Marked Paid with no (or too few) payment rows, e.g. an auto-approved recurring invoice: settled
        if (inv.status === "PAID" && paid < Number(inv.total)) continue
        const balanceForeign = roundMoney(Number(inv.total) - paid)
        if (balanceForeign <= 0) continue
        let rate: number | null
        if (inv.currencyCode === base || inv.exchangeRate != null) rate = await toBaseRate(inv.currencyCode, base, inv.exchangeRate)
        else {
            if (!liveRates.has(inv.currencyCode)) liveRates.set(inv.currencyCode, toBaseRate(inv.currencyCode, base, null))
            rate = await liveRates.get(inv.currencyCode)!
        }
        if (rate === null) {
            unconverted++
            continue
        }
        const due = inv.dueDate ? docDay(inv.dueDate, timeZone) : date // no due date = due on the invoice date
        rows.push({
            id: inv.id, number: inv.invoiceNumber, contactId: inv.contactId, customer: inv.contact?.displayName || "Customer",
            date, due, daysPastDue: daysBetween(due, asOf), currency: inv.currencyCode, balanceForeign, balance: roundMoney(balanceForeign * rate),
        })
    }
    return { rows, base, unconverted }
}

export interface AgeingSummaryRow {
    contactId: string
    customer: string
    buckets: number[]
    total: number
}

/** One row per customer with the five ageing columns, largest balance first, plus the column totals */
export function ageingByCustomer(rows: OpenInvoice[], step: AgeingStep): { labels: string[]; rows: AgeingSummaryRow[]; totals: number[]; total: number } {
    const map = new Map<string, AgeingSummaryRow>()
    for (const r of rows) {
        const row = map.get(r.contactId) ?? { contactId: r.contactId, customer: r.customer, buckets: [0, 0, 0, 0, 0], total: 0 }
        row.buckets[bucketIndex(r.daysPastDue, step)] += r.balance
        row.total += r.balance
        map.set(r.contactId, row)
    }
    const out = [...map.values()].map((r) => ({ ...r, buckets: r.buckets.map(roundMoney), total: roundMoney(r.total) })).sort((a, b) => b.total - a.total)
    const totals = [0, 1, 2, 3, 4].map((i) => roundMoney(out.reduce((s, r) => s + r.buckets[i], 0)))
    return { labels: ageingBuckets(step), rows: out, totals, total: roundMoney(out.reduce((s, r) => s + r.total, 0)) }
}
