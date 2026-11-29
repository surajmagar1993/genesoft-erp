import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { createInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createQuote } from "@/app/actions/sales/quotes"
import { getCustomerLedger, getCustomerTransactions } from "@/app/actions/crm/ledger"
import { loadCustomerList } from "@/app/(dashboard)/crm/contacts/customer-list-data"
import { createPayment } from "@/app/actions/finance/payments"
import { uniformAccess } from "@/lib/access"
import { actAs, addUser, createCustomer, createTestTenant } from "./helpers"

const line = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "" }
const invoice = (contactId: string, due: string): CreateInvoicePayload => ({
    invoice_number: "", customer_name: "Acme", customer_email: "", invoice_date: "2026-10-01", valid_until: due, reference: "",
    status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "",
    supplier_state: "", place_of_supply: "Maharashtra", supply_type: "intra", contact_id: contactId,
    line_items: [{ ...line, product_name: "Service", qty: 1, unit_price: 1000, tax_percent: 18 }],
})

describe("customer page", () => {
    it("shows overdue (it was always 0), document numbers on the statement, and the customer's documents", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const late = await createInvoice(invoice(customer.id, "2020-01-31"))
        await createInvoice(invoice(customer.id, "2099-01-31"))
        await createQuote({
            quote_number: "QT-1", customer_name: "Acme", customer_email: "", quote_date: "2026-10-01", valid_until: "", reference: "",
            status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", contact_id: customer.id, currency_code: "",
            line_items: [{ product_name: "Service", qty: 1, unit_price: 100, tax_percent: 18 }],
        })

        const ledger = await getCustomerLedger(customer.id)
        expect(ledger.summary.outstandingBalance).toBe(2360)
        expect(ledger.summary.overdueAmount).toBe(1180)
        const lateNumber = (await prisma.invoice.findUniqueOrThrow({ where: { id: late.id! } })).invoiceNumber
        expect(ledger.entries.map((e) => e.reference)).toContain(lateNumber)

        const tx = await getCustomerTransactions(customer.id)
        expect(tx.invoices).toHaveLength(2)
        expect(tx.quotes).toHaveLength(1)
        expect(tx.unusedCredits).toBe(0)
    })

    it("the list views filter by type and by balance", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const owes = await createCustomer(tenant.id, "Owes Ltd")
        await prisma.contact.update({ where: { id: owes.id }, data: { balance: 500, type: "COMPANY" } })
        const credit = await createCustomer(tenant.id, "Credit Person")
        await prisma.contact.update({ where: { id: credit.id }, data: { balance: -200, type: "INDIVIDUAL" } })
        await createCustomer(tenant.id, "Square Co")

        expect((await loadCustomerList({ view: "owing" })).customers.map((c) => c.display_name)).toEqual(["Owes Ltd"])
        expect((await loadCustomerList({ view: "credit" })).customers.map((c) => c.display_name)).toEqual(["Credit Person"])
        expect((await loadCustomerList({ view: "business" })).customers.map((c) => c.display_name)).toContain("Owes Ltd")
        expect((await loadCustomerList({})).total).toBe(3)
    })

    it("statement balance follows dates (back-dated entries), payments show their reference, proformas aren't overdue", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const inv = await createInvoice(invoice(customer.id, "2099-01-31"))
        await createPayment({ invoice_id: inv.id!, contact_id: customer.id, amount: 1180, payment_date: "2026-10-20", payment_method: "BANK_TRANSFER", type: "INBOUND", reference: "UTR-42", notes: "", currency_code: "INR" })
        // Saved last but dated first
        await createInvoice({ ...invoice(customer.id, "2099-01-31"), invoice_date: "2026-09-01" })
        await createInvoice({ ...invoice(customer.id, "2020-01-31"), type: "PROFORMA" } as CreateInvoicePayload)

        const ledger = await getCustomerLedger(customer.id)
        expect(ledger.entries.map((e) => e.reference)).toContain("UTR-42")
        // Newest first: the payment on 20 Oct ends at 1180 (the 1 Sep invoice came before it)
        expect(ledger.entries[0]).toMatchObject({ type: "PAYMENT", balance: 1180 })
        expect(ledger.summary.outstandingBalance).toBe(1180)
        expect(ledger.summary.overdueAmount).toBe(0)
    })

    it("a member with CRM access only doesn't see the customer's sales documents", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        await createInvoice(invoice(customer.id, "2099-01-31"))
        const member = await addUser(tenant.id, "USER")
        const settings = (await prisma.tenant.findUniqueOrThrow({ where: { id: tenant.id } })).settings as Record<string, unknown>
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { ...settings, team: { access: { [member.id]: { ...uniformAccess("NONE"), crm: "VIEW" } } } } } })
        actAs(member)
        const tx = await getCustomerTransactions(customer.id)
        expect(tx).toMatchObject({ invoices: null, quotes: null, orders: null, payments: null, creditNotes: null, unusedCredits: null })
        // Nor its statement or amounts
        expect(await getCustomerLedger(customer.id)).toMatchObject({ restricted: true, entries: [], summary: { totalInvoiced: 0 } })
    })
})
