import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createQuote, convertQuoteToInvoice, deleteQuotes, getQuoteView, getQuotes, markQuotesSent, setQuoteStatus, type CreateQuotePayload } from "@/app/actions/sales/quotes"
import { convertOrderToInvoice, convertQuoteToOrder } from "@/app/actions/sales/orders"
import { getInvoiceById } from "@/app/actions/sales/invoices"
import { standardInvoiceData } from "@/lib/invoice-standard"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const payload = (contactId: string): CreateQuotePayload => ({
    quote_number: "", customer_name: "Acme Buyer", customer_email: "", quote_date: "2026-11-01", valid_until: "2026-11-30", reference: "RFQ-9",
    status: "DRAFT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", contact_id: contactId, currency_code: "",
    line_items: [{ product_name: "Laptop rent", description: "Core i5", qty: 2, unit_price: 1000, tax_percent: 18 }],
})

async function setup() {
    const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
    actAs(user)
    const customer = await createCustomer(tenant.id)
    const { id } = await createQuote({ ...payload(customer.id), quote_number: "QT-2026-0001" })
    return { tenant, customer, quoteId: id! }
}

describe("quotes", () => {
    it("shows in the Standard layout as a quotation, with the saved totals and no payment rows", async () => {
        const { quoteId } = await setup()
        const view = (await getQuoteView(quoteId))!
        expect(view).toMatchObject({ doc_kind: "quote", invoice_number: "QT-2026-0001", total: 2360, declaration: "", zatca_tlv: null })
        const d = standardInvoiceData(view)
        expect(d.title).toBe("QUOTATION")
        expect(d.labels).toMatchObject({ number: "Quote#", due: "Expiry Date" })
        expect(d.lines[0]).toMatchObject({ name: "Laptop rent", description: "Core i5", amount: 2000 })
        expect(d.taxGroups.reduce((s, g) => s + g.amount, 0)).toBe(360)
        const pdf = await renderInvoicePdf(view, "CLASSIC")
        expect(pdf.subarray(0, 4).toString()).toBe("%PDF")
    }, 30_000)

    it("converts to a draft invoice that carries the quotation number, once; the quote becomes accepted", async () => {
        const { tenant, quoteId } = await setup()
        const { invoiceId } = unwrap(await convertQuoteToInvoice(quoteId))
        const inv = (await getInvoiceById(invoiceId))!
        expect(inv).toMatchObject({ status: "DRAFT", quotation_number: "QT-2026-0001", reference: "RFQ-9", total: 2360 })
        expect((await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } })).status).toBe("ACCEPTED")
        // A draft isn't on the customer's statement yet
        expect(await prisma.ledgerEntry.count({ where: { tenantId: tenant.id, referenceId: invoiceId } })).toBe(0)
        const again = await convertQuoteToInvoice(quoteId)
        expect(again.success).toBe(false)
        expect(!again.success && again.error).toMatch(/Already invoiced/)
    })

    it("status changes, bulk mark as sent and bulk delete", async () => {
        const { tenant, customer, quoteId } = await setup()
        unwrap(await setQuoteStatus(quoteId, "REJECTED"))
        expect((await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } })).status).toBe("REJECTED")
        const bad = await setQuoteStatus(quoteId, "PAID" as never)
        expect(bad.success).toBe(false)

        const second = (await createQuote({ ...payload(customer.id), quote_number: "QT-2026-0002" })).id!
        expect(unwrap(await markQuotesSent([quoteId, second]))).toMatchObject({ done: 1, skipped: 1 })
        expect((await prisma.quote.findUniqueOrThrow({ where: { id: second } })).status).toBe("SENT")

        expect(unwrap(await deleteQuotes([quoteId, second]))).toMatchObject({ done: 2 })
        expect(await prisma.quote.count({ where: { tenantId: tenant.id } })).toBe(0)
    })

    it("a quote is billed once: not again directly, not through its order, and not ordered after invoicing", async () => {
        const { customer, quoteId } = await setup()
        // quote -> order -> invoice; then the quote itself can't be invoiced
        const { orderId } = await convertQuoteToOrder(quoteId)
        expect(orderId).toBeTruthy()
        expect((await convertQuoteToOrder(quoteId)).error).toMatch(/Already turned into sales order/)
        const fromOrder = await convertOrderToInvoice(orderId!)
        expect(fromOrder.error).toBeNull()
        expect((await convertOrderToInvoice(orderId!)).error).toMatch(/Already invoiced/)
        const direct = await convertQuoteToInvoice(quoteId)
        expect(!direct.success && direct.error).toMatch(/became sales order/)

        // quote -> invoice; then no order from it, and an order made earlier can't bill it again
        const second = (await createQuote({ ...payload(customer.id), quote_number: "QT-2026-0009" })).id!
        unwrap(await convertQuoteToInvoice(second))
        expect((await convertQuoteToOrder(second)).error).toMatch(/Already invoiced/)
    })

    it("the Expired view includes draft and sent quotes past their validity", async () => {
        const { customer, quoteId } = await setup()
        await prisma.quote.update({ where: { id: quoteId }, data: { validUntil: new Date("2020-01-01") } })
        await createQuote({ ...payload(customer.id), quote_number: "QT-2026-0003", valid_until: "2099-01-01" })
        const { data } = await getQuotes(1, 20, { expired: true })
        expect(data.map((q) => q.id)).toEqual([quoteId])
    })

    it("deleting a quote is written to the activity log", async () => {
        const { tenant, quoteId } = await setup()
        unwrap(await deleteQuotes([quoteId]))
        expect(await prisma.tenantAuditLog.count({ where: { tenantId: tenant.id, action: "QUOTE_DELETED" } })).toBe(1)
    })
})

