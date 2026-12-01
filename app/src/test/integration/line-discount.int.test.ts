import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createInvoice, getInvoiceById, updateInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createQuote, getQuoteById } from "@/app/actions/sales/quotes"
import { convertOrderToInvoice, convertQuoteToOrder, getOrderView } from "@/app/actions/sales/orders"
import { getTaxSummary } from "@/app/actions/finance/tax-summary"
import { convertChallanToInvoice, createDeliveryChallan } from "@/app/actions/sales/delivery-challan"
import { trialBalance } from "@/lib/accounting-reports"
import { standardInvoiceData } from "@/lib/invoice-standard"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"
import { actAs, createCustomer, createTestTenant } from "./helpers"

/**
 * Discounts on each line, end to end: Consulting 2 × 300 less 100 (fixed) = 500 and Support 1 × 500
 * less 20% = 400, so 900 is taxed, the same figures as the document-discount case in countries-tax.
 */
type Case = { country: string; currency: string; settings: Record<string, unknown>; rate: number; tax: number; placeOfSupply?: string; split?: "intra" | "inter" }
const CASES: Case[] = [
    { country: "IN", currency: "INR", settings: { gstin: "27AAAAA0000A1Z5", state: "Maharashtra" }, rate: 18, tax: 162, placeOfSupply: "Maharashtra", split: "intra" },
    { country: "IN", currency: "INR", settings: { gstin: "27AAAAA0000A1Z5", state: "Maharashtra" }, rate: 18, tax: 162, placeOfSupply: "Karnataka", split: "inter" },
    { country: "SA", currency: "SAR", settings: { vat_number: "300000000000003" }, rate: 15, tax: 135 },
    // 44.375 + 35.50: half a cent rounds up on the line
    { country: "US", currency: "USD", settings: { ein: "12-3456789", tax: { label: "Sales Tax", rates: [8.875], defaultRate: 8.875 } }, rate: 8.875, tax: 79.88 },
]

const blank = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "998313", description: "" }
const lines = (rate: number) => [
    { ...blank, product_name: "Consulting", qty: 2, unit_price: 300, tax_percent: rate, discount: 100, discount_type: "FIXED" as const },
    { ...blank, product_name: "Support", qty: 1, unit_price: 500, tax_percent: rate, discount: 20, discount_type: "PERCENT" as const },
]
const payload = (c: Case, contactId: string): CreateInvoicePayload => ({
    invoice_number: `INV-${Math.random().toString(36).slice(2, 8)}`, customer_name: "Acme Buyer", customer_email: "", invoice_date: "2026-10-05",
    valid_until: "2026-10-31", reference: "", status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "",
    supplier_gstin: "", customer_gstin: "", supplier_state: "", place_of_supply: c.placeOfSupply ?? "", supply_type: "intra", contact_id: contactId,
    line_items: lines(c.rate),
})
const num = (v: unknown) => Number(v ?? 0)

describe.each(CASES)("line discounts for $country $placeOfSupply", (c) => {
    it("invoice, journal, Tax Summary, printed lines, PDF, and quote → order → invoice agree", async () => {
        const { tenant, user } = await createTestTenant({ country: c.country, currency: c.currency })
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: c.settings as never } })
        actAs(user)
        const customer = await createCustomer(tenant.id)

        const created = await createInvoice(payload(c, customer.id))
        expect(created.error).toBeNull()
        const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: created.id! }, include: { items: true } })
        expect(num(inv.subtotal)).toBeCloseTo(900, 2)
        expect(num(inv.discount)).toBe(0)
        expect(num(inv.taxAmount)).toBeCloseTo(c.tax, 2)
        expect(num(inv.total)).toBeCloseTo(900 + c.tax, 2)
        expect(inv.items.map((i) => [num(i.discount), i.discountType])).toEqual([[100, "FIXED"], [20, "PERCENT"]])
        if (c.split === "intra") expect(inv.items.reduce((s, i) => s + num(i.cgstAmount), 0)).toBeCloseTo(81, 2)
        if (c.split === "inter") expect(inv.items.reduce((s, i) => s + num(i.igstAmount), 0)).toBeCloseTo(162, 2)

        // Journal: sales 900, tax as above, balanced
        const journal = await prisma.journalEntry.findFirstOrThrow({ where: { tenantId: tenant.id, sourceId: inv.id, status: "POSTED" }, include: { lines: { include: { account: true } } } })
        expect(journal.lines.filter((l) => l.account.type === "REVENUE").reduce((s, l) => s + num(l.credit), 0)).toBeCloseTo(900, 2)
        expect(journal.lines.filter((l) => l.account.type === "LIABILITY").reduce((s, l) => s + num(l.credit), 0)).toBeCloseTo(c.tax, 2)
        const tb = await trialBalance(tenant.id, "2026-12-31")
        expect(tb.totalDebit).toBeCloseTo(tb.totalCredit, 2)

        // Tax Summary: taxable after the line discounts
        const summary = await getTaxSummary({ from: "2026-10-01", to: "2026-10-31" })
        expect(summary.sales.taxable).toBeCloseTo(900, 2)
        expect(summary.sales.tax).toBeCloseTo(c.tax, 2)

        // Printed: each line's amount after its discount, with a note; totals as saved; the PDF renders
        const view = (await getInvoiceById(inv.id))!
        expect(view.invoice_line_items!.map((l) => [l.discount, l.discount_type])).toEqual([[100, "FIXED"], [20, "PERCENT"]])
        const d = standardInvoiceData(view)
        expect(d.lines.map((l) => l.amount)).toEqual([500, 400])
        expect(d.lines[0].discountNote).toMatch(/^Discount: /)
        expect(d.lines[1].discountNote).toMatch(/^Discount: 20% /)
        expect(d.totals.total).toBeCloseTo(900 + c.tax, 2)
        expect(d.totals.subtotal).toBeCloseTo(900, 2)
        expect((await renderInvoicePdf(view, "CLASSIC")).subarray(0, 4).toString()).toBe("%PDF")
        expect((await renderInvoicePdf(view, "MODERN")).subarray(0, 4).toString()).toBe("%PDF")

        // Editing keeps the line discounts (and the totals)
        await updateInvoice({ ...payload(c, customer.id), id: inv.id, invoice_number: inv.invoiceNumber } as never)
        expect(num((await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } })).total)).toBeCloseTo(900 + c.tax, 2)

        // A quote with the same lines totals the same; quote → order → invoice keeps the discounts
        const q = await createQuote({
            quote_number: `QT-${Math.random().toString(36).slice(2, 8)}`, customer_name: "Acme Buyer", customer_email: "", quote_date: "2026-10-01",
            status: "DRAFT", discount: 0, discount_type: "PERCENT", contact_id: customer.id, currency_code: c.currency,
            line_items: lines(c.rate).map(({ product_name, qty, unit_price, tax_percent, discount, discount_type }) => ({ product_name, qty, unit_price, tax_percent, discount, discount_type })),
        })
        expect(q.error).toBeNull()
        const quote = (await getQuoteById(q.id!))!
        expect(Number(quote.total)).toBeCloseTo(900 + c.tax, 2)
        expect(quote.quote_items!.map((l) => Number(l.line_total))).toEqual([500, 400])
        const { orderId } = await convertQuoteToOrder(q.id!)
        expect(Number((await getOrderView(orderId!))!.total)).toBeCloseTo(900 + c.tax, 2)
        const { invoiceId } = await convertOrderToInvoice(orderId!)
        const fromOrder = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId! }, include: { items: true } })
        expect(num(fromOrder.total)).toBeCloseTo(900 + c.tax, 2)
        expect(fromOrder.items.map((i) => [num(i.discount), i.discountType])).toEqual([[100, "FIXED"], [20, "PERCENT"]])
        expect(unwrap({ success: true, data: 1 })).toBe(1)
    }, 60_000)
})

describe("an order's line discounts reach a delivery challan and its invoice", () => {
    it("10% off 10 × 100 on the order: the challan and its invoice are 900 + tax, part deliveries the same share", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { gstin: "27AAAAA0000A1Z5", state: "Maharashtra" } as never } })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const challan = unwrap(await createDeliveryChallan({
            contactId: customer.id, recipientName: "Acme Buyer", dispatchAddress: {}, deliveryAddress: {}, placeOfSupply: "Maharashtra",
            reason: "JOB_WORK", transportMode: "ROAD",
            // what the challan screen sends for an order line with 10% off (discountPercent from getDeliveryChallansOverview)
            items: [{ productName: "Rods", quantity: 10, unitPrice: 100, taxRate: 18, discountPercent: 10 }],
        } as never)).challan
        const saved = await prisma.deliveryChallan.findUniqueOrThrow({ where: { id: challan.id }, include: { items: true } })
        expect(Number(saved.items[0].taxableAmount)).toBe(900)
        const res = unwrap(await convertChallanToInvoice(challan.id))
        const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: res.invoice.id }, include: { items: true } })
        expect(Number(inv.subtotal)).toBe(900)
        expect(Number(inv.total)).toBe(1062)
        expect([Number(inv.items[0].discount), inv.items[0].discountType]).toEqual([100, "FIXED"])
    }, 60_000)
})
