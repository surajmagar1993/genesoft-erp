"use server"

import { lineNetAmount, roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { tenantTimeZone } from "@/lib/timezone"
import { docDay, isYmd, widenedRange } from "@/lib/ageing"
import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { getTenantTaxContext } from "@/lib/tenant-tax"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "finance" as const

export interface TaxRateRow {
    rate: number
    taxable: number
    tax: number
    cgst: number
    sgst: number
    igst: number
}

export interface TaxSummaryReport {
    from: string
    to: string
    countryCode: string
    mode: "IN_GST" | "SINGLE"
    taxLabel: string
    taxIdLabel: string
    taxId: string
    currency: string
    locale: string
    sales: { invoiceCount: number; taxable: number; tax: number; byRate: TaxRateRow[]; cgst: number; sgst: number; igst: number }
    creditNotes: { count: number; taxable: number; tax: number }
    purchases: { billCount: number; expenseCount: number; vendorCreditCount: number; taxable: number; tax: number }
    netTaxPayable: number
    /** Documents in another currency: converted to the business's (locked rate; expenses at today's rate), or left out with no rate */
    converted: number
    /** Of those, converted at today's rate (expenses, older documents with no locked rate) */
    convertedToday: number
    unconverted: number
}

const round = roundMoney

/**
 * Basic tax summary for a period: tax charged on sales invoices, less credit
 * notes, less tax paid on bills and expenses. No government filing; this is
 * the figure the business (or its accountant) uses to file.
 */
export async function getTaxSummary(params: { from: string; to: string }): Promise<TaxSummaryReport> {
    const tenantId = await getTenantId(MODULE)
    const ctx = await getTenantTaxContext(tenantId)

    if (!isYmd(params.from) || !isYmd(params.to) || params.from > params.to) {
        throw new Error("Choose a valid date range")
    }
    // The business's calendar days (not the server's): query a widened window, then keep documents dated in the period
    const window = widenedRange(params.from, params.to)
    const timeZone = await tenantTimeZone(tenantId)
    const inPeriod = (d: Date) => { const day = docDay(d, timeZone); return day >= params.from && day <= params.to }

    const [invoicesAll, creditNotesAll, billsAll, expensesAll, vendorCreditsAll] = await Promise.all([
        prisma.invoice.findMany({
            where: {
                tenantId,
                type: "TAX_INVOICE",
                status: { notIn: ["DRAFT", "CANCELLED"] },
                invoiceDate: window,
            },
            select: {
                invoiceDate: true, currencyCode: true, exchangeRate: true,
                discount: true,
                items: {
                    select: {
                        quantity: true, unitPrice: true, discount: true, discountType: true,
                        cgstRate: true, sgstRate: true, igstRate: true, vatRate: true,
                        cgstAmount: true, sgstAmount: true, igstAmount: true, vatAmount: true,
                    },
                },
            },
        }),
        prisma.creditNote.findMany({
            where: { tenantId, status: { notIn: ["DRAFT", "VOID"] }, issueDate: window },
            select: { issueDate: true, currencyCode: true, exchangeRate: true, subtotal: true, taxAmount: true },
        }),
        prisma.bill.findMany({
            where: { tenantId, status: { notIn: ["DRAFT", "VOID"] }, billDate: window },
            select: { billDate: true, currencyCode: true, exchangeRate: true, subtotal: true, taxAmount: true },
        }),
        prisma.expense.findMany({
            where: { tenantId, status: { in: ["APPROVED", "PAID"] }, expenseDate: window,
                // Only expenses in the books (an approved one gets its journal when paid), so this agrees with the ledger
                journalEntryId: { not: null } },
            select: { expenseDate: true, currencyCode: true, amount: true, taxAmount: true },
        }),
        // Credits from suppliers give back input tax (the ledger credits Input tax for them)
        prisma.vendorCredit.findMany({
            where: { tenantId, status: { not: "VOID" }, creditDate: window },
            select: { creditDate: true, currencyCode: true, exchangeRate: true, subtotal: true, taxAmount: true },
        }),
    ])

    // Each document in the business's currency at its locked rate (expenses have none: today's rate); none found = left out
    const base = ctx.currency
    const live = new Map<string, Promise<number | null>>()
    let converted = 0
    let convertedToday = 0
    let unconverted = 0
    const rateOf = async (currency: string, stored: unknown): Promise<number | null> => {
        if (!currency || currency === base) return 1
        const rate = stored != null ? await toBaseRate(currency, base, stored) : await (live.get(currency) ?? live.set(currency, toBaseRate(currency, base, null)).get(currency)!)
        if (rate === null) unconverted++
        else { converted++; if (!(Number(stored) > 0)) convertedToday++ }
        return rate
    }
    const withRate = async <T extends { currencyCode: string; exchangeRate?: unknown }>(rows: T[], date: (r: T) => Date) => {
        const out: (T & { rate: number })[] = []
        for (const r of rows) {
            if (!inPeriod(date(r))) continue
            const rate = await rateOf(r.currencyCode, r.exchangeRate ?? null)
            if (rate !== null) out.push({ ...r, rate })
        }
        return out
    }
    const invoices = await withRate(invoicesAll, (r) => r.invoiceDate)
    const creditNotes = await withRate(creditNotesAll, (r) => r.issueDate)
    const bills = await withRate(billsAll, (r) => r.billDate)
    const expenses = await withRate(expensesAll, (r) => r.expenseDate)

    const byRate = new Map<number, TaxRateRow>()
    let cgst = 0, sgst = 0, igst = 0, taxable = 0, tax = 0
    for (const inv of invoices as unknown as { rate: number; discount: unknown; items: Record<string, unknown>[] }[]) {
        // Tax is charged after the document discount, so the taxable value is too
        // Each line after its own discount, then the document discount (invoice.discount is its amount)
        const net = (it: Record<string, unknown>) => lineNetAmount(Number(it.quantity || 0), Number(it.unitPrice || 0), Number(it.discount || 0), it.discountType === "FIXED" ? "FIXED" : "PERCENT")
        const gross = inv.items.reduce((s, it) => s + net(it), 0)
        const kept = gross > 0 ? 1 - Math.min(Math.max(Number(inv.discount || 0), 0), gross) / gross : 1
        for (const item of inv.items) {
            const n = (k: string) => (k.endsWith("Rate") ? Number(item[k] || 0) : Number(item[k] || 0) * inv.rate)
            const lineTaxable = net(item) * kept * inv.rate
            const rate = n("cgstRate") + n("sgstRate") + n("igstRate") + n("vatRate")
            const lineTax = n("cgstAmount") + n("sgstAmount") + n("igstAmount") + n("vatAmount")
            const row = byRate.get(rate) || { rate, taxable: 0, tax: 0, cgst: 0, sgst: 0, igst: 0 }
            row.taxable += lineTaxable
            row.tax += lineTax
            row.cgst += n("cgstAmount")
            row.sgst += n("sgstAmount")
            row.igst += n("igstAmount")
            byRate.set(rate, row)
            taxable += lineTaxable
            tax += lineTax
            cgst += n("cgstAmount")
            sgst += n("sgstAmount")
            igst += n("igstAmount")
        }
    }

    const sum = <T extends { rate: number }>(rows: T[], key: keyof T) => rows.reduce((total, row) => total + Number(row[key] || 0) * row.rate, 0)
    const cnTax = sum(creditNotes, "taxAmount")
    const vendorCredits = await withRate(vendorCreditsAll, (r) => r.creditDate)
    const purchaseTax = sum(bills, "taxAmount") + sum(expenses, "taxAmount") - sum(vendorCredits, "taxAmount")

    return {
        from: params.from,
        to: params.to,
        countryCode: ctx.regime.countryCode,
        mode: ctx.regime.mode,
        taxLabel: ctx.regime.taxLabel,
        taxIdLabel: ctx.regime.taxIdLabel,
        taxId: ctx.supplierTaxId,
        currency: ctx.currency,
        locale: ctx.regime.locale,
        sales: {
            invoiceCount: invoices.length,
            taxable: round(taxable),
            tax: round(tax),
            cgst: round(cgst),
            sgst: round(sgst),
            igst: round(igst),
            byRate: [...byRate.values()]
                .map((r) => ({ ...r, taxable: round(r.taxable), tax: round(r.tax), cgst: round(r.cgst), sgst: round(r.sgst), igst: round(r.igst) }))
                .sort((a, b) => a.rate - b.rate),
        },
        creditNotes: { count: creditNotes.length, taxable: round(sum(creditNotes, "subtotal")), tax: round(cnTax) },
        purchases: {
            billCount: bills.length,
            expenseCount: expenses.length,
            vendorCreditCount: vendorCredits.length,
            taxable: round(sum(bills, "subtotal") + sum(expenses, "amount") - sum(vendorCredits, "subtotal")),
            tax: round(purchaseTax),
        },
        netTaxPayable: round(tax - cnTax - purchaseTax),
        converted,
        convertedToday,
        unconverted,
    }
}
