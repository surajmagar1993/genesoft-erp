import { prisma } from "@/lib/prisma"
import { roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { tenantTimeZone } from "@/lib/timezone"
import { docDay, widenedRange } from "@/lib/ageing"

const SOURCE: Record<string, string> = {
    MANUAL: "Journal", EXPENSE: "Expense", INVOICE: "Invoice", BILL: "Bill", PAYMENT: "Payment", PAYROLL: "Payroll", OPENING_BALANCE: "Opening balance",
}

export interface DayBookLine { date: string; entry: string; source: string; reference: string; narration: string; account: string; debit: number; credit: number }

/**
 * Day book (Phase 4 Step 4): every POSTED journal line in the period, the business's calendar days, oldest first.
 * Document journals are in the business's currency (the ledger posts at each document's locked rate); expense
 * journals keep the expense's own currency, so one in another currency is converted at today's rate (`converted`),
 * or left out when no rate is found (`unconverted`).
 */
export async function dayBook(tenantId: string, from: string, to: string): Promise<{ lines: DayBookLine[]; converted: number; unconverted: number }> {
    const [tenant, timeZone, entries] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
        tenantTimeZone(tenantId),
        prisma.journalEntry.findMany({
            where: { tenantId, status: "POSTED", date: widenedRange(from, to) },
            orderBy: [{ date: "asc" }, { entryNumber: "asc" }],
            select: {
                date: true, entryNumber: true, sourceType: true, sourceId: true, reference: true, narration: true, currencyCode: true,
                lines: { select: { debit: true, credit: true, account: { select: { code: true, name: true } } }, orderBy: { debit: "desc" } },
            },
        }),
    ])
    const base = tenant?.currencyCode ?? ""
    const rates = new Map<string, Promise<number | null>>()
    const out: DayBookLine[] = []
    let converted = 0
    let unconverted = 0
    for (const e of entries) {
        const date = docDay(e.date, timeZone)
        if (date < from || date > to) continue
        let rate: number | null = 1
        if (e.currencyCode && e.currencyCode !== base) {
            if (!rates.has(e.currencyCode)) rates.set(e.currencyCode, toBaseRate(e.currencyCode, base, null))
            rate = await rates.get(e.currencyCode)!
            if (rate === null) { unconverted++; continue }
            converted++
        }
        for (const l of e.lines) {
            out.push({
                date, entry: e.entryNumber, source: e.sourceId?.startsWith("vendor-credit-refund:") ? "Vendor credit refund" : e.sourceId?.startsWith("vendor-credit:") ? "Vendor credit" : e.sourceId?.startsWith("credit-note-refund:") ? "Credit note refund" : e.sourceId?.startsWith("credit-note:") ? "Credit note" : SOURCE[e.sourceType] ?? e.sourceType, reference: e.reference ?? "", narration: e.narration,
                account: `${l.account.code} ${l.account.name}`, debit: roundMoney(Number(l.debit) * rate), credit: roundMoney(Number(l.credit) * rate),
            })
        }
    }
    // By the business's day (stored moments can cross midnight in UTC), then entry number
    out.sort((a, b) => a.date.localeCompare(b.date) || a.entry.localeCompare(b.entry))
    return { lines: out, converted, unconverted }
}

export interface ExpenseCategoryRow { category: string; count: number; amount: number; tax: number; total: number }

/**
 * Expenses by category: approved and paid expenses dated in the period, before tax, tax and total, in the
 * business's currency. Expenses keep no locked rate, so one in another currency is converted at today's rate
 * (`converted` counts them); one whose rate can't be found is left out (`unconverted`).
 */
export async function expensesByCategory(tenantId: string, from: string, to: string): Promise<{ rows: ExpenseCategoryRow[]; base: string; converted: number; unconverted: number }> {
    const [tenant, timeZone, expenses] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
        tenantTimeZone(tenantId),
        prisma.expense.findMany({
            where: { tenantId, status: { in: ["APPROVED", "PAID"] }, expenseDate: widenedRange(from, to) },
            select: { expenseDate: true, category: true, amount: true, taxAmount: true, totalAmount: true, currencyCode: true },
        }),
    ])
    const base = tenant?.currencyCode ?? ""
    const rates = new Map<string, Promise<number | null>>()
    const map = new Map<string, ExpenseCategoryRow>()
    let converted = 0
    let unconverted = 0
    for (const e of expenses) {
        const day = docDay(e.expenseDate, timeZone)
        if (day < from || day > to) continue
        let rate: number | null = 1
        if (e.currencyCode !== base) {
            if (!rates.has(e.currencyCode)) rates.set(e.currencyCode, toBaseRate(e.currencyCode, base, null))
            rate = await rates.get(e.currencyCode)!
            if (rate === null) { unconverted++; continue }
            converted++
        }
        const name = e.category?.trim() || "Uncategorised"
        // "Travel" and "travel" are one category (shown with the first spelling met)
        const key = name.toLocaleLowerCase()
        const r = map.get(key) ?? { category: name, count: 0, amount: 0, tax: 0, total: 0 }
        r.count++
        r.amount += Number(e.amount) * rate
        r.tax += Number(e.taxAmount) * rate
        r.total += Number(e.totalAmount) * rate
        map.set(key, r)
    }
    const rows = [...map.values()]
        .map((r) => ({ ...r, amount: roundMoney(r.amount), tax: roundMoney(r.tax), total: roundMoney(r.total) }))
        .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category))
    return { rows, base, converted, unconverted }
}
