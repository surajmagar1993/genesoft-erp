import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { createInvoice, getInvoiceById, updateInvoice, updateInvoiceTemplate, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const line = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "997315", description: "" }
const payload = (contactId: string, productId: string): CreateInvoicePayload => ({
    invoice_number: "", customer_name: "Acme", customer_email: "", invoice_date: "2026-10-01", valid_until: "2026-10-31", reference: "PO-1",
    quotation_number: "QT-5", status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "",
    customer_gstin: "", supplier_state: "", place_of_supply: "Maharashtra", supply_type: "intra", contact_id: contactId,
    line_items: [{ ...line, product_name: "Desktop on rent", product_id: productId, qty: 5, unit_price: 1000, tax_percent: 18 }],
})

describe("Standard invoice layout data", () => {
    it("the invoice carries the quotation no., unit, terms, paid amount and addresses; editing keeps its own template", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        await prisma.contact.update({ where: { id: customer.id }, data: { billingAddress: { street: "1 Test Road", city: "Pune", state: "Maharashtra", zip: "411001", country: "India" } } })
        const product = await prisma.product.create({ data: { tenantId: tenant.id, name: "Desktop", type: "SERVICE", unitPrice: 1000, unit: "No" } as never })

        const created = await createInvoice(payload(customer.id, product.id))
        expect(created.error).toBeNull()
        const id = created.id!

        // "This invoice only" template, then an ordinary edit
        expect((await updateInvoiceTemplate(id, "MODERN")).success).toBe(true)
        const first = await getInvoiceById(id)
        await updateInvoice({ ...payload(customer.id, product.id), id, invoice_number: first!.invoice_number, quotation_number: "QT-6" } as never)

        const inv = await getInvoiceById(id)
        expect(inv).toMatchObject({
            template_id: "MODERN", // kept by the edit (it used to be dropped)
            quotation_number: "QT-6",
            reference: "PO-1",
            payment_terms: "Net 30",
            amount_paid: 0,
            customer_billing_address: expect.objectContaining({ street: "1 Test Road", city: "Pune" }),
        })
        expect(inv!.invoice_line_items![0].unit).toBe("No")
    })

    it("saves the chosen payment terms and prints them while the dates still match", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const product = await prisma.product.create({ data: { tenantId: tenant.id, name: "Thing", type: "SERVICE", unitPrice: 10 } as never })
        // 31 Oct is both Net 30 and end of month from 1 Oct: the chosen terms are printed
        const created = await createInvoice({ ...payload(customer.id, product.id), payment_terms: "END_OF_MONTH" })
        const id = created.id!
        expect((await prisma.invoice.findUnique({ where: { id } }))!.paymentTerms).toBe("END_OF_MONTH")
        expect((await getInvoiceById(id))!.payment_terms).toBe("Due end of month")
        expect((await getInvoiceById(id))!.payment_terms_code).toBe("END_OF_MONTH")

        // A due date typed by hand no longer matches the saved terms
        const first = await getInvoiceById(id)
        await updateInvoice({ ...payload(customer.id, product.id), id, invoice_number: first!.invoice_number, valid_until: "2026-10-20", payment_terms: "CUSTOM" } as never)
        expect((await getInvoiceById(id))!.payment_terms).toBe("Custom")

        // Anything that isn't a known code is not saved
        const odd = await createInvoice({ ...payload(customer.id, product.id), payment_terms: "Net 7 days" })
        expect((await prisma.invoice.findUnique({ where: { id: odd.id! } }))!.paymentTerms).toBeNull()
    })

    it("a business with no template chosen gets the Standard layout", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const product = await prisma.product.create({ data: { tenantId: tenant.id, name: "Thing", type: "SERVICE", unitPrice: 10 } as never })
        const created = await createInvoice(payload(customer.id, product.id))
        expect((await getInvoiceById(created.id!))!.template_id).toBe("CLASSIC")
    })
})
