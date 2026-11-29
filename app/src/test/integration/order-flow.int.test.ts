import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { confirmOrders, convertOrderToInvoice, convertQuoteToOrder, createOrder, deleteOrder, deleteOrders, getOrderInvoice, getOrderView, sendOrderEmail, setOrderStatus, updateOrder, type CreateOrderPayload } from "@/app/actions/sales/orders"
import { createQuote } from "@/app/actions/sales/quotes"
import { loadOrderList } from "@/app/(dashboard)/sales/orders/order-list-data"
import { standardInvoiceData } from "@/lib/invoice-standard"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"
import { actAs, addUser, createCustomer, createTestTenant } from "./helpers"

const payload = (contactId: string, number: string): CreateOrderPayload => ({
    order_number: number, customer_name: "Acme Buyer", customer_email: "", order_date: "2026-11-02", expected_date: "2026-11-20", reference: "PO-77",
    status: "DRAFT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", contact_id: contactId, currency_code: "",
    line_items: [{ product_name: "Desktop", description: "Core i3", qty: 3, unit_price: 500, tax_percent: 18 }],
})

async function setup() {
    const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
    actAs(user)
    const customer = await createCustomer(tenant.id)
    const { id } = await createOrder(payload(customer.id, "SO-2026-0001"))
    return { tenant, user, customer, orderId: id! }
}

describe("sales orders", () => {
    it("shows in the Standard layout as a sales order with the saved totals and no payment rows", async () => {
        const { orderId } = await setup()
        const view = (await getOrderView(orderId))!
        expect(view).toMatchObject({ doc_kind: "order", invoice_number: "SO-2026-0001", total: 1770, zatca_tlv: null })
        const d = standardInvoiceData(view)
        expect(d.title).toBe("SALES ORDER")
        expect(d.isSalesDoc).toBe(true)
        expect(d.labels).toMatchObject({ number: "Order#", due: "Expected Date" })
        expect(d.lines[0]).toMatchObject({ name: "Desktop", description: "Core i3", amount: 1500 })
        const pdf = await renderInvoicePdf(view, "CLASSIC")
        expect(pdf.subarray(0, 4).toString()).toBe("%PDF")
    }, 30_000)

    it("statuses move along; an invoiced order can't be cancelled and shows its invoice", async () => {
        const { orderId } = await setup()
        unwrap(await setOrderStatus(orderId, "SHIPPED"))
        expect((await prisma.salesOrder.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("SHIPPED")
        expect((await setOrderStatus(orderId, "PAID" as never)).success).toBe(false)

        expect(await getOrderInvoice(orderId)).toBeNull()
        const { invoiceId } = await convertOrderToInvoice(orderId)
        expect(await getOrderInvoice(orderId)).toMatchObject({ id: invoiceId })
        const cancel = await setOrderStatus(orderId, "CANCELLED")
        expect(!cancel.success && cancel.error).toMatch(/invoiced as/)
    })

    it("bulk confirm only touches drafts; delete is logged", async () => {
        const { tenant, customer, orderId } = await setup()
        const second = (await createOrder(payload(customer.id, "SO-2026-0002"))).id!
        unwrap(await setOrderStatus(second, "DELIVERED"))
        expect(unwrap(await confirmOrders([orderId, second]))).toMatchObject({ done: 1, skipped: 1 })
        expect((await prisma.salesOrder.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("CONFIRMED")

        expect(unwrap(await deleteOrders([orderId, second]))).toMatchObject({ done: 2 })
        expect(await prisma.tenantAuditLog.count({ where: { tenantId: tenant.id, action: "SALES_ORDER_DELETED" } })).toBe(2)
    })

    it("an invoiced order can't be deleted or cancelled until its invoice is cancelled; then it can be billed again", async () => {
        const { orderId } = await setup()
        const { invoiceId } = await convertOrderToInvoice(orderId)
        expect((await deleteOrder(orderId)).error).toMatch(/can't be deleted/)
        expect(unwrap(await deleteOrders([orderId]))).toMatchObject({ done: 0 })
        const viaForm = await updateOrder({ ...payload("", "SO-2026-0001"), id: orderId, contact_id: (await prisma.salesOrder.findUniqueOrThrow({ where: { id: orderId } })).contactId, status: "CANCELLED" })
        expect(viaForm.error).toMatch(/invoiced as/)

        await prisma.invoice.update({ where: { id: invoiceId! }, data: { status: "CANCELLED" } })
        expect(await getOrderInvoice(orderId)).toBeNull()
        const again = await convertOrderToInvoice(orderId)
        expect(again.error).toBeNull()
        await prisma.invoice.update({ where: { id: again.invoiceId! }, data: { status: "CANCELLED" } })
        unwrap(await setOrderStatus(orderId, "CANCELLED"))
        expect((await convertOrderToInvoice(orderId)).error).toMatch(/cancelled/)
    })

    it("statuses only move forward; a cancelled order sends no confirmation; cancelling is for managers and logged", async () => {
        const { tenant, user, customer, orderId } = await setup()
        unwrap(await setOrderStatus(orderId, "DELIVERED"))
        const back = await setOrderStatus(orderId, "DRAFT")
        expect(!back.success && back.error).toMatch(/can't be marked draft/)

        const second = (await createOrder(payload(customer.id, "SO-2026-0002"))).id!
        const clerk = await addUser(tenant.id, "USER")
        actAs(clerk)
        expect((await setOrderStatus(second, "CANCELLED")).success).toBe(false)
        actAs(user)
        unwrap(await setOrderStatus(second, "CANCELLED"))
        expect(await prisma.tenantAuditLog.count({ where: { tenantId: tenant.id, action: "SALES_ORDER_CANCELLED" } })).toBe(1)
        const mail = await sendOrderEmail(second)
        expect(!mail.success && mail.error).toMatch(/cancelled/)
    })

    it("an order made from a quote shows the quote as Quotation#, not as the customer's P.O.; bad view names are ignored", async () => {
        const { customer } = await setup()
        const { id: quoteId } = await createQuote({
            quote_number: "QT-2026-0042", customer_name: "Acme Buyer", customer_email: "", quote_date: "2026-11-01", valid_until: "", reference: "CUST-PO-5",
            status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", contact_id: customer.id, currency_code: "",
            line_items: [{ product_name: "Service", qty: 1, unit_price: 100, tax_percent: 18 }],
        })
        const { orderId } = await convertQuoteToOrder(quoteId!)
        const view = (await getOrderView(orderId!))!
        expect(view).toMatchObject({ quotation_number: "QT-2026-0042", reference: "CUST-PO-5" })
        const list = await loadOrderList({ view: "open" })
        expect(list.total).toBe(2)
    })
})

