import { prisma } from "@/lib/prisma"
import { roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { CREDIT_APPLICATION_PREFIX } from "@/lib/ledger"
import { tenantTimeZone } from "@/lib/timezone"
import { docDay, widenedRange } from "@/lib/ageing"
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
 * Per customer for a period: invoiced (issued tax invoices dated in it), received (money paid in it; a credit
 * note used on an invoice is not money received, it is under Credit notes), credit notes issued in it, and
 * what was still due at the end. Days are the business's own calendar days (`docDay`).
 * All in the business's currency at each document's locked rate (today's when none was locked).
 */
export async function customerBalances(tenantId: string, from: string, to: string): Promise<{ rows: CustomerBalanceRow[]; base: string; unconverted: number }> {
    const window = widenedRange(from, to)
    const [open, invoicesAll, paymentsAll, creditsAll, timeZone] = await Promise.all([
        openInvoicesAsOf(tenantId, to),
        prisma.invoice.findMany({ where: { tenantId, type: { not: "PROFORMA" }, status: { notIn: ["DRAFT", "CANCELLED"] }, invoiceDate: window }, select: { invoiceDate: true, contactId: true, total: true, currencyCode: true, exchangeRate: true, contact: { select: { displayName: true } } } }),
        prisma.payment.findMany({ where: { tenantId, invoiceId: { not: null }, paymentDate: window, OR: [{ reference: null }, { NOT: { reference: { startsWith: CREDIT_APPLICATION_PREFIX } } }] } /* NOT alone would drop payments with no reference (NULL) */, select: { paymentDate: true, amount: true, currencyCode: true, exchangeRate: true, invoice: { select: { contactId: true, contact: { select: { displayName: true } } } } } }),
        prisma.creditNote.findMany({ where: { tenantId, status: { notIn: ["DRAFT", "VOID"] }, issueDate: window }, select: { issueDate: true, contactId: true, total: true, currencyCode: true, exchangeRate: true, contact: { select: { displayName: true } } } }),
        tenantTimeZone(tenantId),
    ])
    const inPeriod = (d: Date) => { const day = docDay(d, timeZone); return day >= from && day <= to }
    const invoices = invoicesAll.filter((i) => inPeriod(i.invoiceDate))
    const payments = paymentsAll.filter((p) => inPeriod(p.paymentDate))
    const credits = creditsAll.filter((c) => inPeriod(c.issueDate))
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
