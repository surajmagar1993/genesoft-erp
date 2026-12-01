import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createInvoice, deleteInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createPayment, deletePayment } from "@/app/actions/finance/payments"
import { createBill } from "@/app/actions/finance/bills"
import { createExpense } from "@/app/actions/finance/expenses"
import { getPeriodLock, setPeriodLock } from "@/app/actions/finance/period-lock"
import { rebuildLedger } from "@/lib/ledger"
import { actAs, addUser, createCustomer, createTestTenant } from "./helpers"

const blank = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "" }
const invoice = (contactId: string, n: string, date: string): CreateInvoicePayload => ({
    invoice_number: n, customer_name: "x", customer_email: "", invoice_date: date, valid_until: date, reference: "", status: "SENT",
    discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "", supplier_state: "", place_of_supply: "",
    supply_type: "intra", contact_id: contactId, line_items: [{ ...blank, product_name: "Service", qty: 1, unit_price: 1000, tax_percent: 0 }],
})
const bill = (contactId: string, date: string) => ({
    contactId, billNumber: `B-${date}`, status: "OPEN", billDate: new Date(`${date}T00:00:00Z`), dueDate: new Date(`${date}T00:00:00Z`), subtotal: 100, taxAmount: 0, discount: 0, total: 100, currencyCode: "INR",
    items: [{ productId: null, description: "Supplies", hsnSacCode: "", quantity: 1, unitPrice: 100, taxPercent: 0, taxAmount: 0, lineTotal: 100 }],
}) as never

describe("transaction locking (Phase 6 Step 1)", () => {
    it("nothing on or before the lock date can be created, changed or deleted; journals there stay; only admins move it, with a reason to reopen", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "AE", currency: "AED" })
        actAs(admin)
        const c = await createCustomer(tenant.id)
        const old = (await createInvoice(invoice(c.id, "INV-OLD", "2026-03-15"))).id!
        expect((await createPayment({ invoice_id: old, contact_id: c.id, amount: 400, payment_date: "2026-03-20", payment_method: "CASH" })).error).toBeNull()
        const pay = await prisma.payment.findFirstOrThrow({ where: { invoiceId: old } })
        const journalsBefore = await prisma.journalEntry.findMany({ where: { tenantId: tenant.id, status: "POSTED" }, select: { id: true } })

        expect(await setPeriodLock({ lockDate: "2099-01-01" })).toMatchObject({ success: false, error: expect.stringMatching(/before today/) })
        unwrap(await setPeriodLock({ lockDate: "2026-03-31" }))
        expect(unwrap(await getPeriodLock())).toMatchObject({ lockDate: "2026-03-31", canChange: true })

        const locked = expect.stringMatching(/locked up to 31 Mar 2026/)
        expect((await createInvoice(invoice(c.id, "INV-2", "2026-03-31"))).error).toEqual(locked)
        expect((await createInvoice(invoice(c.id, "INV-3", "2026-04-01"))).error).toBeNull() // the day after is open
        expect((await createPayment({ invoice_id: old, contact_id: c.id, amount: 100, payment_date: "2026-03-25", payment_method: "CASH" })).error).toEqual(locked)
        // A payment today on an old invoice is fine (its own date is open)
        expect((await createPayment({ invoice_id: old, contact_id: c.id, amount: 100, payment_date: new Date().toISOString().slice(0, 10), payment_method: "CASH" })).error).toBeNull()
        expect((await deletePayment(pay.id)).error).toEqual(locked)
        expect((await deleteInvoice(old)).error).toEqual(locked)
        expect(await createBill(bill(c.id, "2026-02-10"))).toMatchObject({ success: false, error: locked })
        const acct = await prisma.account.create({ data: { tenantId: tenant.id, code: "5999", name: "Misc", type: "EXPENSE" } as never })
        expect((await createExpense({ title: "Old", category: "Misc", accountId: acct.id, amount: 10, expenseDate: "2026-01-10", status: "PAID", autoPostJournal: true })).error).toEqual(locked)

        // Rebuild leaves locked journals alone
        await rebuildLedger(tenant.id)
        const stillThere = await prisma.journalEntry.count({ where: { id: { in: journalsBefore.map((j) => j.id) }, status: "POSTED" } })
        expect(stillThere).toBe(journalsBefore.length)

        // Only admins; reopening needs a reason
        const manager = await addUser(tenant.id, "MANAGER")
        actAs(manager)
        expect(await setPeriodLock({ lockDate: null, reason: "x" })).toMatchObject({ success: false })
        expect(unwrap(await getPeriodLock()).canChange).toBe(false)
        actAs(admin)
        expect(await setPeriodLock({ lockDate: "2026-02-28" })).toMatchObject({ success: false, error: expect.stringMatching(/why/) })
        unwrap(await setPeriodLock({ lockDate: "2026-02-28", reason: "Correct a March invoice" }))
        expect((await createInvoice(invoice(c.id, "INV-4", "2026-03-31"))).error).toBeNull()
        unwrap(await setPeriodLock({ lockDate: null, reason: "Year-end adjustments" }))
        expect(unwrap(await getPeriodLock()).history.map((h) => [h.from, h.to])).toEqual([["2026-02-28", null], ["2026-03-31", "2026-02-28"], [null, "2026-03-31"]])
    })
})
