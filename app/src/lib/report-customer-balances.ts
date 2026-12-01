import { prisma } from "@/lib/prisma"
import { roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { endOfDay } from "@/lib/accounting-reports"
import { openInvoicesAsOf } from "@/lib/report-receivables"

export interface CustomerBalanceRow {
    contactId: string
    customer: string
    invoiced: number
    received: number
    credited: number
    /** Unpaid invoices on the last day (= the AR ageing total for that day) */
    balanceDue: number
}

/**
 * Per customer for a period: invoiced (issued tax invoices dated in it), received (payments dated in it,
 * credit-note applications included), credit notes issued in it, and what was still due at the end.
 * All in the business's currency at each document's locked rate (today's when none was locked).
 */
export async function customerBalances(tenantId: string, from: string, to: string): Promise<{ rows: CustomerBalanceRow[]; base: string; unconverted: number }> {
    const start = new Date(`${from}T00:00:00.000Z`)
    const end = endOfDay(to)
    const [open, invoices, payments, credits] = await Promise.all([
        openInvoicesAsOf(tenantId, to),
        prisma.invoice.findMany({ where: { tenantId, type: { not: "PROFORMA" }, status: { notIn: ["DRAFT", "CANCELLED"] }, invoiceDate: { gte: start, lte: end } }, select: { contactId: true, total: true, currencyCode: true, exchangeRate: true, contact: { select: { displayName: true } } } }),
        prisma.payment.findMany({ where: { tenantId, invoiceId: { not: null }, paymentDate: { gte: start, lte: end } }, select: { amount: true, currencyCode: true, exchangeRate: true, invoice: { select: { contactId: true, contact: { select: { displayName: true } } } } } }),
        prisma.creditNote.findMany({ where: { tenantId, status: { notIn: ["DRAFT", "VOID"] }, issueDate: { gte: start, lte: end } }, select: { contactId: true, total: true, currencyCode: true, exchangeRate: true, contact: { select: { displayName: true } } } }),
    ])
    const base = open.base
    let unconverted = open.unconverted
    const live = new Map<string, Promise<number | null>>()
    const rate = (currency: string, stored: unknown) => {
        if (currency === base || stored != null) return toBaseRate(currency, base, stored)
        if (!live.has(currency)) live.set(currency, toBaseRate(currency, base, null))
        return live.get(currency)!
    }
    const map = new Map<string, CustomerBalanceRow>()
    const row = (id: string, name: string | undefined) => {
        const r = map.get(id) ?? { contactId: id, customer: name || "Customer", invoiced: 0, received: 0, credited: 0, balanceDue: 0 }
        map.set(id, r)
        return r
    }
    const add = async (id: string | null | undefined, name: string | undefined, key: "invoiced" | "received" | "credited", amount: unknown, currency: string, stored: unknown) => {
        if (!id) return
        const r = await rate(currency, stored)
        if (r === null) { unconverted++; return }
        row(id, name)[key] += Number(amount) * r
    }
    for (const i of invoices) await add(i.contactId, i.contact?.displayName, "invoiced", i.total, i.currencyCode, i.exchangeRate)
    for (const p of payments) await add(p.invoice?.contactId, p.invoice?.contact?.displayName, "received", p.amount, p.currencyCode, p.exchangeRate)
    for (const c of credits) await add(c.contactId, c.contact?.displayName, "credited", c.total, c.currencyCode, c.exchangeRate)
    for (const o of open.rows) row(o.contactId, o.customer).balanceDue += o.balance
    const rows = [...map.values()]
        .map((r) => ({ ...r, invoiced: roundMoney(r.invoiced), received: roundMoney(r.received), credited: roundMoney(r.credited), balanceDue: roundMoney(r.balanceDue) }))
        .sort((a, b) => b.balanceDue - a.balanceDue || a.customer.localeCompare(b.customer))
    return { rows, base, unconverted }
}
