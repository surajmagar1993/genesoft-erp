import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createBill, deleteBill, updateBillStatus } from "@/app/actions/finance/bills"
import { deletePayment } from "@/app/actions/finance/payments"
import { getTaxSummary } from "@/app/actions/finance/tax-summary"
import { applyVendorCredit, createVendorCredit, getVendorCredit, getVendorCredits, recordVendorCreditRefund, voidVendorCredit } from "@/app/actions/finance/vendor-credits"
import { trialBalance } from "@/lib/accounting-reports"
import { computeProfitAndLoss } from "@/lib/profit-and-loss"
import { vendorBalances } from "@/lib/report-customer-balances"
import { openBillsAsOf } from "@/lib/report-receivables"
import { rebuildLedger } from "@/lib/ledger"
import { businessToday } from "@/lib/attendance"
import { actAs, addUser, createTestTenant } from "./helpers"

const bill = (contactId: string, number: string, date: string, total: number) => ({
    contactId, billNumber: number, status: "OPEN", billDate: new Date(`${date}T00:00:00Z`), dueDate: new Date(`${date}T00:00:00Z`), subtotal: total, taxAmount: 0, discount: 0, total, currencyCode: "AED",
    items: [{ productId: null, description: "Supplies", hsnSacCode: "", quantity: 1, unitPrice: total, taxPercent: 0, taxAmount: 0, lineTotal: total }],
}) as never

describe("vendor credits (Phase 6 Step 2)", () => {
    it("a supplier's credit lowers payables and purchases, is used on a bill or refunded, and every report agrees", async () => {
        const { tenant, user } = await createTestTenant({ country: "AE", currency: "AED" })
        actAs(user)
        const v = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Supplier Co" } })
        const other = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Other Supplier" } })
        const b = unwrap(await createBill(bill(v.id, "SUP-1", "2026-11-05", 1000)))!.id

        expect(await createVendorCredit({ contactId: v.id, creditDate: "2026-11-10", items: [] })).toMatchObject({ success: false })
        expect(await createVendorCredit({ contactId: other.id, billId: b, creditDate: "2026-11-10", items: [{ description: "x", quantity: 1, unitPrice: 1, taxRate: 0 }] })).toMatchObject({ success: false, error: expect.stringMatching(/different vendor/) })
        // 2 × 150 + 5% tax = 315
        const vc = unwrap(await createVendorCredit({ contactId: v.id, billId: b, creditDate: "2026-11-10", vendorReference: "CN-778", items: [{ description: "Damaged units returned", quantity: 2, unitPrice: 150, taxRate: 5 }] }))
        let d = unwrap(await getVendorCredit(vc.id))!
        expect(d).toMatchObject({ number: "VC-0001", subtotal: 300, taxAmount: 15, total: 315, remaining: 315, status: "OPEN", openBills: [{ number: "SUP-1", due: 1000 }] })

        // Use 200 on the bill: the bill is part paid, no cash moved
        expect(await applyVendorCredit({ vendorCreditId: vc.id, billId: b, amount: 400 })).toMatchObject({ success: false, error: expect.stringMatching(/Only AED 315.00/) })
        unwrap(await applyVendorCredit({ vendorCreditId: vc.id, billId: b, amount: 200 }))
        expect((await prisma.bill.findUniqueOrThrow({ where: { id: b } })).status).toBe("PARTIALLY_PAID")
        expect((await openBillsAsOf(tenant.id, (await businessToday(tenant.id)).today)).rows[0].balance).toBe(800) // the use is dated today, the business's day
        // A bill a credit was used on can't be voided; deleting the use gives the credit back
        expect(await updateBillStatus(b, "VOID" as never)).toMatchObject({ success: false, error: expect.stringMatching(/vendor credit was used/) })
        const use = await prisma.payment.findFirstOrThrow({ where: { tenantId: tenant.id, billId: b } })
        expect((await deletePayment(use.id)).error).toBeNull()
        expect(unwrap(await getVendorCredit(vc.id))).toMatchObject({ used: 0, remaining: 315, status: "OPEN" })
        unwrap(await applyVendorCredit({ vendorCreditId: vc.id, billId: b, amount: 200 }))
        expect(await recordVendorCreditRefund({ vendorCreditId: vc.id, amount: 10, refundDate: "2026-11-09", paymentMethod: "CASH" })).toMatchObject({ success: false, error: expect.stringMatching(/before the credit/) })
        // The vendor refunds the remaining 115: closed
        expect(await recordVendorCreditRefund({ vendorCreditId: vc.id, amount: 200, refundDate: "2026-11-20", paymentMethod: "BANK_TRANSFER" })).toMatchObject({ success: false })
        unwrap(await recordVendorCreditRefund({ vendorCreditId: vc.id, amount: 115, refundDate: "2026-11-20", paymentMethod: "BANK_TRANSFER", reference: "UTR1" }))
        d = unwrap(await getVendorCredit(vc.id))!
        expect(d).toMatchObject({ status: "CLOSED", used: 200, refunded: 115, remaining: 0 })
        expect(d.applications.map((a) => [a.billNumber, a.amount])).toEqual([["SUP-1", 200]])
        expect(await voidVendorCredit(vc.id)).toMatchObject({ success: false, error: expect.stringMatching(/used or refunded/) })

        // Ledger: balanced; payables = 1000 − 315 + 115 = 800; the use on the bill posted nothing
        await rebuildLedger(tenant.id)
        const tb = await trialBalance(tenant.id, "2026-12-31")
        expect(tb.balanced).toBe(true)
        const row = (code: string) => tb.rows.find((r) => r.code === code)
        expect(row("2100")!.credit - row("2100")!.debit).toBe(800)
        expect(await prisma.journalEntry.count({ where: { tenantId: tenant.id, status: "POSTED", reference: { startsWith: "SUP-1" }, sourceType: "PAYMENT" } })).toBe(0)
        // P&L purchases: 1000 − 300 (before tax)
        const pnl = await computeProfitAndLoss(tenant.id, "2026-11-01", "2026-11-30")
        expect(pnl.expenses.bills).toBe(700)
        // Vendor balances: paid excludes the credit use; credits shown separately
        const vb = await vendorBalances(tenant.id, "2026-11-01", "2026-11-30")
        // (balance due on 30 Nov is still 1000: the credit was used on the bill today; unused credit shows under Credits, as for customers)
        expect(vb.rows.find((r) => r.vendor === "Supplier Co")).toMatchObject({ billed: 1000, paid: 0, credited: 315, balanceDue: 1000 })

        // Tax Summary: the credit's 15 of input tax comes off purchases
        const tax = await getTaxSummary({ from: "2026-11-01", to: "2026-11-30" })
        expect(tax.purchases).toMatchObject({ vendorCreditCount: 1, taxable: 700, tax: -15 })

        // A credit not yet used can be voided; its journal goes
        const vc2 = unwrap(await createVendorCredit({ contactId: v.id, creditDate: "2026-11-25", items: [{ description: "Rebate", quantity: 1, unitPrice: 50, taxRate: 0 }] }))
        unwrap(await voidVendorCredit(vc2.id))
        expect(await prisma.journalEntry.count({ where: { tenantId: tenant.id, status: "POSTED", sourceId: `vendor-credit:${vc2.id}` } })).toBe(0)
        expect(unwrap(await getVendorCredits(1, 25, { view: "void" })).data.map((r) => r.number)).toEqual(["VC-0002"])

        // Deleting the bill gives back the credit used on it
        const vc3 = unwrap(await createVendorCredit({ contactId: v.id, creditDate: "2026-11-26", items: [{ description: "Price correction", quantity: 1, unitPrice: 40, taxRate: 0 }] }))
        unwrap(await applyVendorCredit({ vendorCreditId: vc3.id, billId: b, amount: 40 }))
        expect(unwrap(await getVendorCredit(vc3.id))).toMatchObject({ status: "CLOSED", remaining: 0 })
        expect((await deleteBill(b)).error).toBeNull()
        expect(unwrap(await getVendorCredit(vc3.id))).toMatchObject({ status: "OPEN", used: 0, remaining: 40 })

        // Only Finance managers change them; other businesses see nothing
        const staff = await addUser(tenant.id, "USER")
        actAs(staff)
        expect(await createVendorCredit({ contactId: v.id, creditDate: "2026-11-25", items: [{ description: "x", quantity: 1, unitPrice: 1, taxRate: 0 }] })).toMatchObject({ success: false })
        const outsider = await createTestTenant()
        actAs(outsider.user)
        expect(unwrap(await getVendorCredit(vc.id))).toBeNull()
        expect(await voidVendorCredit(vc2.id)).toMatchObject({ success: false })
    })
})
