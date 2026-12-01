import { prisma } from "@/lib/prisma"
import { roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { CREDIT_APPLICATION_PREFIX, VENDOR_CREDIT_APPLICATION_PREFIX } from "@/lib/ledger"
import { tenantTimeZone } from "@/lib/timezone"
import { docDay, widenedRange } from "@/lib/ageing"
import { openBillsAsOf, openInvoicesAsOf } from "@/lib/report-receivables"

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
        prisma.invoice.findMany({ where: { tenantId, type: { not: "PROFORMA" }, status: { notIn: ["DRAFT", "CANCELLED"] }, invoiceDate: window }, select: { id: true, invoiceDate: true, contactId: true, total: true, currencyCode: true, exchangeRate: true, contact: { select: { displayName: true } } } }),
        prisma.payment.findMany({ where: { tenantId, invoiceId: { not: null }, invoice: { type: { not: "PROFORMA" }, status: { notIn: ["DRAFT", "CANCELLED"] } }, paymentDate: window, OR: [{ reference: null }, { NOT: { reference: { startsWith: CREDIT_APPLICATION_PREFIX } } }] } /* NOT alone would drop payments with no reference (NULL) */, select: { invoiceId: true, paymentDate: true, amount: true, currencyCode: true, exchangeRate: true, invoice: { select: { contactId: true, contact: { select: { displayName: true } } } } } }),
        prisma.creditNote.findMany({ where: { tenantId, status: { notIn: ["DRAFT", "VOID"] }, issueDate: window }, select: { id: true, issueDate: true, contactId: true, total: true, currencyCode: true, exchangeRate: true, contact: { select: { displayName: true } } } }),
        tenantTimeZone(tenantId),
    ])
    const inPeriod = (d: Date) => { const day = docDay(d, timeZone); return day >= from && day <= to }
    const invoices = invoicesAll.filter((i) => inPeriod(i.invoiceDate))
    const payments = paymentsAll.filter((p) => inPeriod(p.paymentDate))
    const credits = creditsAll.filter((c) => inPeriod(c.issueDate))
    const base = open.base
    // Documents left out for want of a rate, each counted once (a payment counts under its document)
    const skipped = new Set(open.unconvertedIds)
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
    const add = async (doc: string, id: string | null | undefined, name: string | undefined, key: "invoiced" | "received" | "credited", amount: unknown, currency: string, stored: unknown) => {
        if (!id) return
        const r = await rate(currency, stored)
        if (r === null) { skipped.add(doc); return }
        row(id, name)[key] += Number(amount) * r
    }
    for (const i of invoices) await add(i.id, i.contactId, i.contact?.displayName, "invoiced", i.total, i.currencyCode, i.exchangeRate)
    for (const p of payments) await add(p.invoiceId!, p.invoice?.contactId, p.invoice?.contact?.displayName, "received", p.amount, p.currencyCode, p.exchangeRate)
    for (const c of credits) await add(`cn:${c.id}`, c.contactId, c.contact?.displayName, "credited", c.total, c.currencyCode, c.exchangeRate)
    for (const o of open.rows) row(o.contactId, o.party).balanceDue += o.balance
    const rows = [...map.values()]
        .map((r) => ({ ...r, invoiced: roundMoney(r.invoiced), received: roundMoney(r.received), credited: roundMoney(r.credited), balanceDue: roundMoney(r.balanceDue) }))
        .sort((a, b) => b.balanceDue - a.balanceDue || a.customer.localeCompare(b.customer))
    return { rows, base, unconverted: skipped.size }
}

export interface VendorBalanceRow {
    contactId: string
    vendor: string
    billed: number
    paid: number
    /** Credits from the vendor dated in the period */
    credited: number
    /** Unpaid bills on the last day (= the AP ageing total for that day) */
    balanceDue: number
}

/** Per vendor for a period: billed (issued bills dated in it), paid (money paid on bills in it; a vendor credit used on a bill is not money paid, it is under Credits), credits from the vendor dated in it, and what was still owed at the end */
export async function vendorBalances(tenantId: string, from: string, to: string): Promise<{ rows: VendorBalanceRow[]; base: string; unconverted: number }> {
    const window = widenedRange(from, to)
    const [open, billsAll, paymentsAll, creditsAll, timeZone] = await Promise.all([
        openBillsAsOf(tenantId, to),
        prisma.bill.findMany({ where: { tenantId, status: { notIn: ["DRAFT", "VOID"] }, billDate: window }, select: { id: true, billDate: true, contactId: true, total: true, currencyCode: true, exchangeRate: true, contact: { select: { displayName: true } } } }),
        prisma.payment.findMany({ where: { tenantId, billId: { not: null }, bill: { status: { notIn: ["DRAFT", "VOID"] } }, paymentDate: window, OR: [{ reference: null }, { NOT: { reference: { startsWith: VENDOR_CREDIT_APPLICATION_PREFIX } } }] }, select: { billId: true, paymentDate: true, amount: true, currencyCode: true, exchangeRate: true, bill: { select: { contactId: true, contact: { select: { displayName: true } } } } } }),
        prisma.vendorCredit.findMany({ where: { tenantId, status: { not: "VOID" }, creditDate: window }, select: { id: true, creditDate: true, contactId: true, total: true, currencyCode: true, exchangeRate: true, contact: { select: { displayName: true } } } }),
        tenantTimeZone(tenantId),
    ])
    const base = open.base
    // Documents left out for want of a rate, each counted once (a payment counts under its document)
    const skipped = new Set(open.unconvertedIds)
    const live = new Map<string, Promise<number | null>>()
    const rate = (currency: string, stored: unknown) => {
        if (currency === base || stored != null) return toBaseRate(currency, base, stored)
        if (!live.has(currency)) live.set(currency, toBaseRate(currency, base, null))
        return live.get(currency)!
    }
    const inPeriod = (d: Date) => { const day = docDay(d, timeZone); return day >= from && day <= to }
    const map = new Map<string, VendorBalanceRow>()
    const row = (id: string, name: string | undefined) => {
        const r = map.get(id) ?? { contactId: id, vendor: name || "Vendor", billed: 0, paid: 0, credited: 0, balanceDue: 0 }
        map.set(id, r)
        return r
    }
    const add = async (doc: string, id: string | null | undefined, name: string | undefined, key: "billed" | "paid" | "credited", amount: unknown, currency: string, stored: unknown) => {
        if (!id) return
        const r = await rate(currency, stored)
        if (r === null) { skipped.add(doc); return }
        row(id, name)[key] += Number(amount) * r
    }
    for (const b of billsAll) if (inPeriod(b.billDate)) await add(b.id, b.contactId, b.contact?.displayName, "billed", b.total, b.currencyCode, b.exchangeRate)
    for (const p of paymentsAll) if (inPeriod(p.paymentDate)) await add(p.billId!, p.bill?.contactId, p.bill?.contact?.displayName, "paid", p.amount, p.currencyCode, p.exchangeRate)
    for (const c of creditsAll) if (inPeriod(c.creditDate)) await add(c.id, c.contactId, c.contact?.displayName, "credited", c.total, c.currencyCode, c.exchangeRate)
    for (const o of open.rows) row(o.contactId, o.party).balanceDue += o.balance
    const rows = [...map.values()]
        .map((r) => ({ ...r, billed: roundMoney(r.billed), paid: roundMoney(r.paid), credited: roundMoney(r.credited), balanceDue: roundMoney(r.balanceDue) }))
        .sort((a, b) => b.balanceDue - a.balanceDue || a.vendor.localeCompare(b.vendor))
    return { rows, base, unconverted: skipped.size }
}
