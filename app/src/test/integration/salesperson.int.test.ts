import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createInvoice, getInvoiceById, updateInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { convertQuoteToInvoice, createQuote, getQuoteById } from "@/app/actions/sales/quotes"
import { convertOrderToInvoice, convertQuoteToOrder, getOrderView } from "@/app/actions/sales/orders"
import { getSalespeople } from "@/app/actions/sales/salespeople"
import { actAs, addUser, createCustomer, createTestTenant } from "./helpers"

const line = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "" }
const invoicePayload = (contactId: string, salespersonId: string | null): CreateInvoicePayload => ({
    invoice_number: "", customer_name: "Acme", customer_email: "", invoice_date: "2026-11-01", valid_until: "2026-11-30", reference: "",
    status: "DRAFT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "",
    supplier_state: "", place_of_supply: "", supply_type: "intra", contact_id: contactId, salesperson_id: salespersonId,
    line_items: [{ ...line, product_name: "Service", product_id: null, qty: 1, unit_price: 100, tax_percent: 18 }],
} as CreateInvoicePayload)
const quotePayload = (contactId: string, salespersonId: string, number: string) => ({
    quote_number: number, customer_name: "Acme", customer_email: "", quote_date: "2026-11-01", valid_until: "2026-11-30", reference: "",
    status: "DRAFT" as const, discount: 0, discount_type: "PERCENT" as const, contact_id: contactId, salesperson_id: salespersonId, currency_code: "",
    line_items: [{ product_name: "Service", qty: 1, unit_price: 100, tax_percent: 18 }],
})

describe("salesperson on sales documents", () => {
    it("saves a team member, shows their name, refuses another business's member and can be cleared", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        const rep = await addUser(tenant.id, "USER")
        const other = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)

        const { id, error } = await createInvoice(invoicePayload(customer.id, rep.id))
        expect(error).toBeNull()
        expect(await getInvoiceById(id!)).toMatchObject({ salesperson_id: rep.id, salesperson_name: "USER User" })

        const refused = await createInvoice(invoicePayload(customer.id, other.user.id))
        expect(refused.error).toMatch(/Team member not found/)

        const inv = (await getInvoiceById(id!))!
        await updateInvoice({ ...invoicePayload(customer.id, null), id: id!, invoice_number: inv.invoice_number } as never)
        expect((await getInvoiceById(id!))!.salesperson_id).toBeNull()

        // A member who has left: kept on a document that already has them, refused as a new choice
        await prisma.user.update({ where: { id: rep.id }, data: { isActive: false } })
        const kept = await createInvoice(invoicePayload(customer.id, null))
        expect((await createInvoice(invoicePayload(customer.id, rep.id))).error).toMatch(/no longer active/)
        const keptInv = (await getInvoiceById(kept.id!))!
        expect((await updateInvoice({ ...invoicePayload(customer.id, rep.id), id: kept.id!, invoice_number: keptInv.invoice_number } as never)).error).toMatch(/no longer active/)
        await prisma.invoice.update({ where: { id: kept.id! }, data: { salespersonId: rep.id } })
        expect((await updateInvoice({ ...invoicePayload(customer.id, rep.id), id: kept.id!, invoice_number: keptInv.invoice_number } as never)).error).toBeNull()
        expect((await createInvoice(invoicePayload(customer.id, "not-a-uuid"))).error).toMatch(/Team member not found/)

        // The picker lists active members only, plus one already on a document
        expect((await getSalespeople()).map((p) => p.id)).not.toContain(rep.id)
        expect((await getSalespeople(rep.id)).find((p) => p.id === rep.id)).toMatchObject({ active: false })
        expect((await getSalespeople(other.user.id)).map((p) => p.id)).not.toContain(other.user.id)
    })

    it("carries from quote to order to invoice, and from quote straight to invoice", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        const rep = await addUser(tenant.id, "USER")
        actAs(user)
        const customer = await createCustomer(tenant.id)

        const q1 = await createQuote(quotePayload(customer.id, rep.id, "QT-1"))
        expect((await getQuoteById(q1.id!))!.salesperson_id).toBe(rep.id)
        const { orderId } = await convertQuoteToOrder(q1.id!)
        expect((await getOrderView(orderId!))!.salesperson_name).toBe("USER User")
        const { invoiceId } = await convertOrderToInvoice(orderId!)
        expect((await getInvoiceById(invoiceId!))!.salesperson_id).toBe(rep.id)

        const q2 = await createQuote(quotePayload(customer.id, rep.id, "QT-2"))
        const { invoiceId: directId } = unwrap(await convertQuoteToInvoice(q2.id!))
        expect((await getInvoiceById(directId))!.salesperson_id).toBe(rep.id)
    })
})
