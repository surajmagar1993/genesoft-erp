import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createPayment } from "@/app/actions/finance/payments"
import { createStatementLink, getCustomerLedger } from "@/app/actions/crm/ledger"
import { customerStatementDocument } from "@/lib/customer-statement"
import { createStatementToken, verifyStatementToken } from "@/lib/statement-share"
import { renderStatementPdf } from "@/lib/pdf/StatementPdf"
import { GET as ownStatement } from "@/app/api/customers/[id]/statement/route"
import { GET as sharedStatement } from "@/app/api/statement/[token]/route"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const invoice = (contactId: string, date: string, amount: number): CreateInvoicePayload => ({
    invoice_number: "", customer_name: "Acme", customer_email: "", invoice_date: date, valid_until: "2099-01-31", reference: "",
    status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "",
    supplier_state: "", place_of_supply: "Maharashtra", supply_type: "intra", contact_id: contactId,
    line_items: [{ cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "", product_name: "Service", qty: 1, unit_price: amount, tax_percent: 0 }],
})

describe("customer statement PDF and share link", () => {
    it("matches the customer page, renders, and shares by a signed link that expires", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const first = await createInvoice(invoice(customer.id, "2026-09-01", 1000))
        await createInvoice(invoice(customer.id, "2026-10-05", 500))
        await createPayment({ invoice_id: first.id!, contact_id: customer.id, amount: 400, payment_date: "2026-10-10", payment_method: "BANK_TRANSFER", type: "INBOUND", reference: "", notes: "", currency_code: "INR" })

        // Same figures as the customer page
        const ledger = await getCustomerLedger(customer.id)
        const all = (await customerStatementDocument(tenant.id, customer.id))!
        expect(all.closing).toBe(ledger.summary.outstandingBalance)
        expect(all.closing).toBe(1100)

        const october = (await customerStatementDocument(tenant.id, customer.id, "2026-10-01", "2026-10-31"))!
        expect(october.opening).toBe(1000)
        expect(october.shown.map((e) => e.type)).toEqual(["INVOICE", "PAYMENT"])
        expect(october.totals).toEqual({ debit: 500, credit: 400 })
        expect((await renderStatementPdf(october)).subarray(0, 4).toString()).toBe("%PDF")

        // Signed-in download; another business's customer is not found
        const own = await ownStatement(new Request("http://x/?from=2026-10-01"), { params: Promise.resolve({ id: customer.id }) })
        expect(own.status).toBe(200)
        expect(own.headers.get("Content-Disposition")).toMatch(/^attachment; filename="Statement-/)
        const other = await createTestTenant({ country: "IN", currency: "INR" })
        const theirs = await createCustomer(other.tenant.id, "Not yours")
        expect((await ownStatement(new Request("http://x/"), { params: Promise.resolve({ id: theirs.id }) })).status).toBe(404)

        // Share link: logged, opens without sign-in, shows the chosen period
        const { path } = unwrap(await createStatementLink(customer.id, "2026-10-01", "2026-10-31"))
        const token = path.split("/").pop()!
        expect(verifyStatementToken(token)).toMatchObject({ tenantId: tenant.id, contactId: customer.id, from: "2026-10-01", to: "2026-10-31" })
        expect(await prisma.tenantAuditLog.count({ where: { tenantId: tenant.id, action: "STATEMENT_LINK_CREATED" } })).toBe(1)
        const shared = await sharedStatement(new Request("http://x"), { params: Promise.resolve({ token }) })
        expect(shared.status).toBe(200)
        expect(shared.headers.get("Content-Disposition")).toMatch(/^inline;/)
        expect((await createStatementLink(theirs.id)).success).toBe(false)
    })

    it("refuses tampered, expired and closed-business links", async () => {
        const { tenant } = await createTestTenant({ country: "IN", currency: "INR" })
        const customer = await createCustomer(tenant.id)
        const later = new Date(Date.now() + 86_400_000)
        const token = createStatementToken(tenant.id, customer.id, "", "", later)
        const open = (t: string) => sharedStatement(new Request("http://x"), { params: Promise.resolve({ token: t }) })

        expect((await open(token)).status).toBe(200)
        // Changing the dates or the customer breaks the signature
        expect(verifyStatementToken(token.replace(".-.-.", ".20200101.-."))).toBeNull()
        expect(verifyStatementToken(token.replace(customer.id, tenant.id))).toBeNull()
        expect(verifyStatementToken(createStatementToken(tenant.id, customer.id, "", "", new Date(Date.now() - 1000)))).toBeNull()
        expect((await open("junk")).status).toBe(404)

        await prisma.tenant.update({ where: { id: tenant.id }, data: { isActive: false } })
        expect((await open(token)).status).toBe(404)
    })
})

describe("payment labels on the statement", () => {
    it("never shows internal codes", async () => {
        const { paymentLabel } = await import("@/lib/customer-statement")
        expect(paymentLabel("DEP-APPLY:5dc8066d-6444-411e-96ac-d098eb92dd8d", "INV-1")).toBe("Security deposit used for INV-1")
        expect(paymentLabel("CN-APPLY:CN-2026-0001", "INV-1")).toBe("Credit note CN-2026-0001 for INV-1")
        expect(paymentLabel("DEP-REFUND:x")).toBe("Security deposit refund")
        expect(paymentLabel("UTR123", "INV-1")).toBe("UTR123")
        expect(paymentLabel(null, "INV-1")).toBe("Payment for INV-1")
    })
})
