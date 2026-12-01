import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createBill } from "@/app/actions/finance/bills"
import { createPayment } from "@/app/actions/finance/payments"
import { ageingByParty, openBillsAsOf } from "@/lib/report-receivables"
import { vendorBalances } from "@/lib/report-customer-balances"
import { actAs, createTestTenant } from "./helpers"
import { docDay } from "@/lib/ageing"
import { tenantTimeZone } from "@/lib/timezone"

const bill = (contactId: string, number: string, date: string, due: string, total: number, status = "OPEN") => ({
    contactId, billNumber: number, status, billDate: new Date(`${date}T00:00:00Z`), dueDate: new Date(`${due}T00:00:00Z`), subtotal: total, taxAmount: 0, discount: 0, total, currencyCode: "INR",
    items: [{ productId: null, description: "Supplies", hsnSacCode: "", quantity: 1, unitPrice: total, taxPercent: 0, taxAmount: 0, lineTotal: total }],
}) as never

describe("payables reports", () => {
    it("AP ageing counts issued bills after payments as of the day, and agrees with vendor balances", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const v1 = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Steel Supplier" } })
        const v2 = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Paper Mart" } })
        const b1 = unwrap(await createBill(bill(v1.id, "B-1", "2026-10-20", "2026-11-05", 2000)))!.id
        expect((await createPayment({ bill_id: b1, contact_id: v1.id, amount: 500, payment_date: "2026-11-25", payment_method: "BANK_TRANSFER" as never, type: "OUTBOUND" })).error).toBeNull()
        unwrap(await createBill(bill(v2.id, "B-2", "2026-12-05", "2026-12-15", 300)))
        unwrap(await createBill(bill(v2.id, "B-3", "2026-12-05", "2026-12-15", 999, "DRAFT")))

        const asOf = "2026-12-10"
        const open = await openBillsAsOf(tenant.id, asOf)
        expect(open.rows.map((r) => [r.party, r.number, r.balance, r.daysPastDue])).toEqual([
            ["Steel Supplier", "B-1", 1500, 35],
            ["Paper Mart", "B-2", 300, -5],
        ])
        const a = ageingByParty(open.rows, 15)
        expect(a.totals).toEqual([300, 0, 0, 1500, 0])
        expect(a.total).toBe(1800)

        const vb = await vendorBalances(tenant.id, "2026-11-01", asOf)
        expect(vb.rows.find((r) => r.vendor === "Steel Supplier")).toMatchObject({ billed: 0, paid: 500, balanceDue: 1500 })
        expect(vb.rows.find((r) => r.vendor === "Paper Mart")).toMatchObject({ billed: 300, paid: 0, balanceDue: 300 })
        expect(vb.rows.reduce((s, r) => s + r.balanceDue, 0)).toBe(a.total)

        const other = await createTestTenant()
        expect((await openBillsAsOf(other.tenant.id, asOf)).rows).toEqual([])
    })

    it("a bill marked Paid by hand is settled from today on, but still owed on earlier days", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const v = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Hand Marked" } })
        const id = unwrap(await createBill(bill(v.id, "B-9", "2026-10-01", "2026-10-15", 5000)))!.id
        await prisma.bill.update({ where: { id }, data: { status: "PAID" } })
        expect((await openBillsAsOf(tenant.id, "2026-11-01")).rows.map((r) => r.number)).toEqual(["B-9"])
        // The business's today (India), not the UTC date: they differ every evening after 18:30 UTC
        const today = docDay(new Date(), await tenantTimeZone(tenant.id))
        expect((await openBillsAsOf(tenant.id, today > "2026-11-01" ? today : "2099-01-01")).rows).toEqual([])
    })
})
