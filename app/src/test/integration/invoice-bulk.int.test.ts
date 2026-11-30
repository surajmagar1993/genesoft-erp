import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createInvoice, deleteDraftInvoices, getInvoiceDueSummary, getInvoices, markInvoicesSent, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createPayment } from "@/app/actions/finance/payments"
import { loadInvoiceList } from "@/app/(dashboard)/sales/invoices/invoice-list-data"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const line = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "" }
const payload = (contactId: string, status: "DRAFT" | "SENT", due = ""): CreateInvoicePayload => ({
    invoice_number: "", customer_name: "Acme", customer_email: "", invoice_date: "2026-10-01", valid_until: due, reference: "",
    status, discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "",
    supplier_state: "", place_of_supply: "Maharashtra", supply_type: "intra", contact_id: contactId,
    line_items: [{ ...line, product_name: "Service", qty: 1, unit_price: 1000, tax_percent: 18 }],
})

async function setup() {
    const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
    actAs(user)
    const customer = await createCustomer(tenant.id)
    return { tenant, customer }
}

describe("invoice list bulk actions", () => {
    it("Mark as sent: a draft gets its customer statement entry and journal once; non-drafts are skipped", async () => {
        const { tenant, customer } = await setup()
        const draft = (await createInvoice(payload(customer.id, "DRAFT"))).id!
        const sent = (await createInvoice(payload(customer.id, "SENT"))).id!
        const balanceBefore = Number((await prisma.contact.findUniqueOrThrow({ where: { id: customer.id } })).balance)
        expect(await prisma.ledgerEntry.count({ where: { tenantId: tenant.id, referenceId: draft } })).toBe(0)

        const res = unwrap(await markInvoicesSent([draft, sent, "not-an-id"]))
        expect(res).toMatchObject({ done: 1, problems: [] })
        expect((await prisma.invoice.findUniqueOrThrow({ where: { id: draft } })).status).toBe("SENT")
        expect(await prisma.ledgerEntry.count({ where: { tenantId: tenant.id, referenceId: draft } })).toBe(1)
        expect(Number((await prisma.contact.findUniqueOrThrow({ where: { id: customer.id } })).balance)).toBe(balanceBefore + 1180)
        expect(await prisma.journalEntry.count({ where: { tenantId: tenant.id, sourceId: draft, status: "POSTED" } })).toBe(1)

        // again: nothing changes (it is no longer a draft)
        expect(unwrap(await markInvoicesSent([draft]))).toMatchObject({ done: 0, skipped: 1 })
        expect(await prisma.ledgerEntry.count({ where: { tenantId: tenant.id, referenceId: draft } })).toBe(1)
    })

    it("Mark as sent respects the customer's credit limit", async () => {
        const { customer } = await setup()
        await prisma.contact.update({ where: { id: customer.id }, data: { creditLimit: 500 } })
        const draft = (await createInvoice(payload(customer.id, "DRAFT"))).id!
        const res = unwrap(await markInvoicesSent([draft]))
        expect(res.done).toBe(0)
        expect(res.problems[0]).toMatch(/credit limit/)
        expect((await prisma.invoice.findUniqueOrThrow({ where: { id: draft } })).status).toBe("DRAFT")
    })

    it("Delete drafts deletes only drafts", async () => {
        const { tenant, customer } = await setup()
        const draft = (await createInvoice(payload(customer.id, "DRAFT"))).id!
        const sent = (await createInvoice(payload(customer.id, "SENT"))).id!
        const res = unwrap(await deleteDraftInvoices([draft, sent]))
        expect(res).toMatchObject({ done: 1, skipped: 1 })
        expect(await prisma.invoice.count({ where: { tenantId: tenant.id } })).toBe(1)
        expect(await prisma.invoice.findUnique({ where: { id: sent } })).not.toBeNull()
    })

    it("the Overdue view lists unpaid invoices past their due date", async () => {
        const { customer } = await setup()
        const late = (await createInvoice(payload(customer.id, "SENT", "2020-01-31"))).id!
        await createInvoice(payload(customer.id, "SENT", "2099-01-31"))
        await createInvoice(payload(customer.id, "DRAFT", "2020-01-31"))
        const { data } = await getInvoices(1, 20, { statuses: ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"], overdue: true })
        expect(data.map((i) => i.id)).toEqual([late])
    })

    it("the Payment due strip sums balances after payments, in the business currency, without drafts or proformas", async () => {
        const { tenant, customer } = await setup()
        const today = new Date().toISOString().slice(0, 10)
        const in10 = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)
        // overdue 1180, part paid 180 → 1000 owed
        const late = (await createInvoice(payload(customer.id, "SENT", "2020-01-31"))).id!
        const paid = await createPayment({ invoice_id: late, contact_id: customer.id, amount: 180, payment_date: today, payment_method: "CASH" })
        expect(paid.error ?? null).toBeNull()
        // overdue foreign invoice at its locked rate: 1180 × 2
        const usd = (await createInvoice(payload(customer.id, "SENT", "2020-02-29"))).id!
        await prisma.invoice.update({ where: { id: usd }, data: { currencyCode: "USD", exchangeRate: 2 } })
        await createInvoice(payload(customer.id, "SENT", today))
        await createInvoice(payload(customer.id, "SENT", in10))
        await createInvoice(payload(customer.id, "SENT", "2099-01-31"))
        await createInvoice(payload(customer.id, "DRAFT", "2020-01-31"))
        const proforma = (await createInvoice(payload(customer.id, "SENT", "2020-01-31"))).id!
        await prisma.invoice.update({ where: { id: proforma }, data: { type: "PROFORMA" } })

        expect(await getInvoiceDueSummary()).toEqual({ overdue: 1000 + 2360, dueToday: 1180, dueSoon: 1180, currency: tenant.currencyCode })
    })

    it("the list loader reads the view, search and paging from the URL, clamps them and keeps the query for links", async () => {
        const { customer } = await setup()
        const draft = (await createInvoice(payload(customer.id, "DRAFT"))).id!
        const sent = (await createInvoice(payload(customer.id, "SENT"))).id!
        expect((await loadInvoiceList({ view: "draft" })).invoices.map((i) => i.id)).toEqual([draft])
        // an unknown view shows everything; bad paging falls back
        const all = await loadInvoiceList({ view: "nonsense", page: "abc", limit: "5000" })
        expect(all).toMatchObject({ total: 2, page: 1, pageSize: 100 })
        // ?status= (older links) wins over the view
        expect((await loadInvoiceList({ view: "draft", status: "SENT" })).invoices.map((i) => i.id)).toEqual([sent])
        // the row's balance comes with the list (payments loaded)
        expect((await loadInvoiceList({ view: "unpaid" })).invoices[0].amount_paid).toBe(0)
        expect((await loadInvoiceList({ view: "draft", search: "x y" })).query).toBe("view=draft&search=x+y")
    })
})

