import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { createInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createPayment } from "@/app/actions/finance/payments"
import { ageingByParty, openInvoicesAsOf } from "@/lib/report-receivables"
import { customerBalances } from "@/lib/report-customer-balances"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const blank = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "" }
const invoice = (contactId: string, date: string, due: string, price: number, extra: Partial<CreateInvoicePayload> = {}): CreateInvoicePayload => ({
    invoice_number: `INV-${Math.random().toString(36).slice(2, 8)}`, customer_name: "Acme", customer_email: "", invoice_date: date, valid_until: due, reference: "",
    status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "", supplier_state: "",
    place_of_supply: "", supply_type: "intra", contact_id: contactId,
    line_items: [{ ...blank, product_name: "Service", qty: 1, unit_price: price, tax_percent: 0 }], ...extra,
})

describe("receivables reports", () => {
    it("ageing counts issued invoices after payments as of the day, and agrees with customer balances", async () => {
        const { tenant, user } = await createTestTenant({ country: "AE", currency: "AED" })
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { trn: "100000000000003", tax: { label: "VAT", rates: [0, 5], defaultRate: 0 } } as never } })
        actAs(user)
        const a = await createCustomer(tenant.id, "Alpha Trading")
        const b = await createCustomer(tenant.id, "Beta Stores")

        // Alpha: 1,000 due 1 Nov (40 days late on 11 Dec), 300 paid on 20 Nov, 200 more paid on 15 Dec (after the day)
        const i1 = (await createInvoice(invoice(a.id, "2026-10-15", "2026-11-01", 1000))).id!
        expect((await createPayment({ invoice_id: i1, contact_id: a.id, amount: 300, payment_date: "2026-11-20", payment_method: "BANK_TRANSFER" as never })).error).toBeNull()
        expect((await createPayment({ invoice_id: i1, contact_id: a.id, amount: 200, payment_date: "2026-12-15", payment_method: "BANK_TRANSFER" as never })).error).toBeNull()
        // Alpha: 500 not due until 20 Dec (Current)
        await createInvoice(invoice(a.id, "2026-12-01", "2026-12-20", 500))
        // Beta: 800 due 1 Oct (71 days late); a draft and a proforma that must not count; an invoice dated after the day
        await createInvoice(invoice(b.id, "2026-09-20", "2026-10-01", 800))
        await createInvoice(invoice(b.id, "2026-12-01", "2026-12-05", 999, { status: "DRAFT" }))
        await createInvoice(invoice(b.id, "2026-12-01", "2026-12-05", 777, { type: "PROFORMA", status: "SENT" } as never))
        await createInvoice(invoice(b.id, "2026-12-12", "2026-12-30", 111))

        const asOf = "2026-12-11"
        const open = await openInvoicesAsOf(tenant.id, asOf)
        expect(open.base).toBe("AED")
        expect(open.rows.map((r) => [r.party, r.balance, r.daysPastDue]).sort()).toEqual([
            ["Alpha Trading", 500, -9],
            ["Alpha Trading", 700, 40],
            ["Beta Stores", 800, 71],
        ])

        const by15 = ageingByParty(open.rows, 15)
        expect(by15.labels).toEqual(["Current", "1–15", "16–30", "31–45", "Over 45"])
        expect(by15.rows).toEqual([
            { contactId: a.id, party: "Alpha Trading", buckets: [500, 0, 0, 700, 0], total: 1200 },
            { contactId: b.id, party: "Beta Stores", buckets: [0, 0, 0, 0, 800], total: 800 },
        ])
        expect(by15.totals).toEqual([500, 0, 0, 700, 800])
        const by30 = ageingByParty(open.rows, 30)
        expect(by30.totals).toEqual([500, 0, 700, 800, 0])
        expect(by30.total).toBe(2000)

        // Customer balances for November–11 December agree with the ageing total
        const cb = await customerBalances(tenant.id, "2026-11-01", asOf)
        const alpha = cb.rows.find((r) => r.customer === "Alpha Trading")!
        expect(alpha).toMatchObject({ invoiced: 500, received: 300, credited: 0, balanceDue: 1200 })
        expect(cb.rows.reduce((s, r) => s + r.balanceDue, 0)).toBe(by30.total)

        // A credit note used on an invoice is a credit, not money received (it would count twice)
        await prisma.payment.create({ data: { tenantId: tenant.id, invoiceId: i1, contactId: a.id, amount: 50, paymentDate: new Date("2026-12-02T00:00:00Z"), paymentMethod: "OTHER", type: "INBOUND", reference: "CN-APPLY:CN-1", currencyCode: "AED" } as never })
        expect((await customerBalances(tenant.id, "2026-11-01", asOf)).rows.find((r) => r.customer === "Alpha Trading")).toMatchObject({ received: 300, balanceDue: 1150 })

        // Another business sees none of it
        const other = await createTestTenant({ country: "AE", currency: "AED" })
        expect((await openInvoicesAsOf(other.tenant.id, asOf)).rows).toEqual([])
    })

    it("converts a foreign invoice at its locked rate", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const c = await createCustomer(tenant.id, "Overseas Ltd")
        const id = (await createInvoice(invoice(c.id, "2026-11-01", "2026-11-30", 100))).id!
        await prisma.invoice.update({ where: { id }, data: { currencyCode: "USD", exchangeRate: 83.5 } })
        const open = await openInvoicesAsOf(tenant.id, "2026-12-01")
        expect(open.rows).toMatchObject([{ currency: "USD", balanceForeign: 100, balance: 8350, daysPastDue: 1 }])
    })
})

describe("report days follow the business's calendar", () => {
    it("an invoice saved with a clock time counts on the business's own day; Paid counts as settled", async () => {
        const { tenant, user } = await createTestTenant({ country: "US", currency: "USD" })
        actAs(user)
        const c = await createCustomer(tenant.id, "Late Evening Co")
        const id = (await createInvoice(invoice(c.id, "2026-12-01", "2026-12-01", 100))).id!
        // 8 pm on 1 Dec in New York is 01:00 on 2 Dec UTC
        await prisma.invoice.update({ where: { id }, data: { invoiceDate: new Date("2026-12-02T01:00:00Z") } })
        expect((await openInvoicesAsOf(tenant.id, "2026-12-01")).rows.map((r) => r.date)).toEqual(["2026-12-01"])
        await prisma.invoice.update({ where: { id }, data: { status: "PAID" } })
        // "Paid" without payments settles only from today on: ask as of a day that is always today or later
        expect((await openInvoicesAsOf(tenant.id, "2099-12-31")).rows).toEqual([])
    })
})

describe("dashboard: received this month", () => {
    it("counts payments recorded without a reference, and not credit notes used on invoices", async () => {
        const { getDashboardStats } = await import("@/app/actions/reports/stats")
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const c = await createCustomer(tenant.id, "Walk-in")
        const today = new Date()
        const ymd = today.toISOString().slice(0, 10)
        const id = (await createInvoice(invoice(c.id, ymd, ymd, 1000))).id!
        expect((await createPayment({ invoice_id: id, contact_id: c.id, amount: 400, payment_date: ymd, payment_method: "CASH" as never })).error).toBeNull()
        await prisma.payment.create({ data: { tenantId: tenant.id, invoiceId: id, contactId: c.id, amount: 100, paymentDate: today, paymentMethod: "OTHER", type: "INBOUND", reference: "CN-APPLY:CN-9", currencyCode: "INR" } as never })
        expect((await getDashboardStats()).receivedThisMonth).toBe(400)
    })
})
