import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createBill, updateBill, updateBillStatus } from "@/app/actions/finance/bills"
import { createExpense, updateExpenseStatus } from "@/app/actions/finance/expenses"
import { convertPOToBill, updatePurchaseOrderStatus } from "@/app/actions/purchase"
import { decideApproval, getApprovalStatus, myApprovals, saveApprovalRule } from "@/app/actions/approvals"
import { actAs, addUser, createTestTenant } from "./helpers"

const bill = (contactId: string, number: string, total: number, status = "OPEN") => ({
    contactId, billNumber: number, status, billDate: new Date(), dueDate: new Date(), subtotal: total, taxAmount: 0, discount: 0, total, currencyCode: "AED",
    items: [{ productId: null, description: "Supplies", hsnSacCode: "", quantity: 1, unitPrice: total, taxPercent: 0, taxAmount: 0, lineTotal: total }],
}) as never

describe("approval chains (Phase 6 Step 4)", () => {
    it("documents over a rule's amount wait for each level, never the submitter's own approval, and move on when approved", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "AE", currency: "AED" })
        const manager = await addUser(tenant.id, "MANAGER")
        const staff = await addUser(tenant.id, "USER")
        actAs(admin)
        const v = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Supplier Co" } })

        // Bills from 1,000: a manager of Finance; from 10,000: a manager, then an admin
        expect(await saveApprovalRule(null, { docType: "BILL", minAmount: 1000, steps: [] })).toMatchObject({ success: false })
        unwrap(await saveApprovalRule(null, { docType: "BILL", minAmount: 1000, steps: [{ approver: "MODULE_MANAGER" }] }))
        unwrap(await saveApprovalRule(null, { docType: "BILL", minAmount: 10000, steps: [{ approver: "MODULE_MANAGER" }, { approver: "ADMIN" }] }))
        actAs(manager)
        expect(await saveApprovalRule(null, { docType: "EXPENSE", minAmount: 0, steps: [{ approver: "ADMIN" }] })).toMatchObject({ success: false }) // admins only

        // Below every rule: opens as usual
        actAs(staff)
        const small = unwrap(await createBill(bill(v.id, "B-SMALL", 500)))!
        expect(small.status).toBe("OPEN")
        // 20,000 from the form "open": stays a draft, waiting for two levels; nothing posted
        const big = unwrap(await createBill(bill(v.id, "B-BIG", 20000)))!
        expect(big.status).toBe("DRAFT")
        expect(await prisma.journalEntry.count({ where: { tenantId: tenant.id, reference: "B-BIG", status: "POSTED" } })).toBe(0)
        expect(unwrap(await getApprovalStatus("BILL", big.id))).toMatchObject({ status: "PENDING", level: 1, levels: 2 })
        // Opening it by hand is refused while it waits (even for a Finance manager)
        actAs(manager)
        expect(await updateBillStatus(big.id, "OPEN" as never)).toMatchObject({ success: false, error: expect.stringMatching(/needs approval/) })

        // Level 1: a Finance manager (the admin counts too, but the manager acts); level 2: an admin
        actAs(staff)
        expect(unwrap(await myApprovals())).toEqual([])
        const req = (await prisma.approvalRequest.findFirstOrThrow({ where: { tenantId: tenant.id, docId: big.id } })).id
        expect(await decideApproval(req, "APPROVED")).toMatchObject({ success: false })
        actAs(manager)
        expect(unwrap(await myApprovals()).map((r) => [r.title, r.level])).toEqual([["Bill B-BIG", 1]])
        expect(await decideApproval(req, "REJECTED", "")).toMatchObject({ success: false, error: expect.stringMatching(/why/) })
        expect(unwrap(await decideApproval(req, "APPROVED"))).toMatchObject({ status: "PENDING" })
        expect(await decideApproval(req, "APPROVED")).toMatchObject({ success: false }) // the admin's level now
        actAs(admin)
        expect(unwrap(await decideApproval(req, "APPROVED"))).toMatchObject({ status: "APPROVED" })
        expect((await prisma.bill.findUniqueOrThrow({ where: { id: big.id } })).status).toBe("OPEN")
        expect(await prisma.journalEntry.count({ where: { tenantId: tenant.id, reference: "B-BIG", status: "POSTED" } })).toBe(1)
        expect(await prisma.notification.count({ where: { tenantId: tenant.id, userId: staff.id, title: { contains: "approved" } } })).toBe(1)
        // Opened by approval: on the supplier's statement like any open bill
        expect(await prisma.ledgerEntry.count({ where: { tenantId: tenant.id, referenceId: big.id } })).toBe(1)

        // A new supplier (same amount) needs approving again, and leaves the old supplier's statement
        const v2 = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Other Supplier" } })
        actAs(staff)
        unwrap(await updateBill(big.id, { contactId: v2.id } as never))
        expect((await prisma.bill.findUniqueOrThrow({ where: { id: big.id } })).status).toBe("DRAFT")
        expect(await prisma.ledgerEntry.count({ where: { tenantId: tenant.id, referenceId: big.id } })).toBe(0)
        await prisma.bill.update({ where: { id: big.id }, data: { contactId: v.id } })

        // A new amount starts again: back to draft under the rule for the new amount
        actAs(staff)
        unwrap(await updateBill(big.id, { ...(bill(v.id, "B-BIG", 25000) as object), items: [{ productId: null, description: "Supplies", hsnSacCode: "", quantity: 1, unitPrice: 25000, taxPercent: 0, taxAmount: 0, lineTotal: 25000 }] } as never))
        expect((await prisma.bill.findUniqueOrThrow({ where: { id: big.id } })).status).toBe("DRAFT")
        expect(unwrap(await getApprovalStatus("BILL", big.id))).toMatchObject({ status: "PENDING", level: 1 })

        // Never your own: the manager's own bill goes to another manager or admin; the admin can approve it
        actAs(manager)
        const own = unwrap(await createBill(bill(v.id, "B-OWN", 2000)))!
        const ownReq = (await prisma.approvalRequest.findFirstOrThrow({ where: { tenantId: tenant.id, docId: own.id } })).id
        expect(await decideApproval(ownReq, "APPROVED")).toMatchObject({ success: false, error: expect.stringMatching(/someone else/) })
        actAs(admin)
        unwrap(await decideApproval(ownReq, "APPROVED"))

        // Expenses: the only admin approving their own needs a note; a rejected one is rejected
        unwrap(await saveApprovalRule(null, { docType: "EXPENSE", minAmount: 100, steps: [{ approver: "ADMIN" }] }))
        const acct = await prisma.account.create({ data: { tenantId: tenant.id, code: "5200", name: "Rent", type: "EXPENSE" } as never })
        const cash = await prisma.account.create({ data: { tenantId: tenant.id, code: "1000", name: "Cash", type: "ASSET" } as never })
        expect((await createExpense({ title: "Laptop", category: "Equipment", accountId: acct.id, paymentAccountId: cash.id, amount: 500, expenseDate: new Date().toISOString().slice(0, 10), status: "PAID", autoPostJournal: true })).error).toBeUndefined()
        const exp = await prisma.expense.findFirstOrThrow({ where: { tenantId: tenant.id, title: "Laptop" } })
        expect([exp.status, exp.journalEntryId]).toEqual(["PENDING_APPROVAL", null])
        expect((await updateExpenseStatus(exp.id, "PAID" as never)).error).toMatch(/needs approval/)
        const expReq = (await prisma.approvalRequest.findFirstOrThrow({ where: { tenantId: tenant.id, docId: exp.id } })).id
        expect(await decideApproval(expReq, "APPROVED")).toMatchObject({ success: false, error: expect.stringMatching(/add a note/) })
        unwrap(await decideApproval(expReq, "APPROVED", "Only admin; checked the invoice"))
        expect((await prisma.expense.findUniqueOrThrow({ where: { id: exp.id } })).status).toBe("APPROVED")
        expect((await updateExpenseStatus(exp.id, "PAID" as never)).error).toBeUndefined()
        // A rejected expense can't just be paid: it goes through approval again
        expect((await createExpense({ title: "Gadget", category: "Equipment", accountId: acct.id, paymentAccountId: cash.id, amount: 400, expenseDate: new Date().toISOString().slice(0, 10), status: "PENDING_APPROVAL", autoPostJournal: true })).error).toBeUndefined()
        const gadget = await prisma.expense.findFirstOrThrow({ where: { tenantId: tenant.id, title: "Gadget" } })
        const gReq = (await prisma.approvalRequest.findFirstOrThrow({ where: { tenantId: tenant.id, docId: gadget.id } })).id
        unwrap(await decideApproval(gReq, "REJECTED", "Not in the budget"))
        expect((await prisma.expense.findUniqueOrThrow({ where: { id: gadget.id } })).status).toBe("REJECTED")
        expect((await updateExpenseStatus(gadget.id, "PAID" as never)).error).toMatch(/needs approval/)

        // Purchase orders: sending one over the rule waits for approval, then it's approved
        unwrap(await saveApprovalRule(null, { docType: "PURCHASE_ORDER", minAmount: 0, steps: [{ approver: "PERSON", userId: manager.id }] }))
        const po = await prisma.purchaseOrder.create({ data: { tenantId: tenant.id, vendorId: v.id, orderNumber: "PO-1", status: "DRAFT", total: 300, currencyCode: "AED" } as never })
        // A draft order can't be billed (it may be waiting for approval)
        expect(await convertPOToBill(po.id)).toMatchObject({ success: false, error: expect.stringMatching(/Approve or send/) })
        // The manager named in the rule submits one: nobody else is named, so it falls to the admins (never stuck)
        const po2 = await prisma.purchaseOrder.create({ data: { tenantId: tenant.id, vendorId: v.id, orderNumber: "PO-2", status: "DRAFT", total: 100, currencyCode: "AED" } as never })
        actAs(manager)
        expect(await updatePurchaseOrderStatus(po2.id, "SENT" as never)).toMatchObject({ success: false })
        const po2Req = (await prisma.approvalRequest.findFirstOrThrow({ where: { tenantId: tenant.id, docId: po2.id } })).id
        expect(await decideApproval(po2Req, "APPROVED")).toMatchObject({ success: false })
        actAs(admin)
        unwrap(await decideApproval(po2Req, "APPROVED"))
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po2.id } })).status).toBe("APPROVED")
        actAs(admin)
        expect(await updatePurchaseOrderStatus(po.id, "SENT" as never)).toMatchObject({ success: false, error: expect.stringMatching(/needs approval/) })
        actAs(manager)
        const poReq = (await prisma.approvalRequest.findFirstOrThrow({ where: { tenantId: tenant.id, docId: po.id } })).id
        unwrap(await decideApproval(poReq, "APPROVED"))
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).status).toBe("APPROVED")

        // Another business can't see or decide anything
        const other = await createTestTenant()
        actAs(other.user)
        expect(unwrap(await myApprovals())).toEqual([])
        const pendingAny = await prisma.approvalRequest.findFirstOrThrow({ where: { tenantId: tenant.id, status: "PENDING" } })
        expect(await decideApproval(pendingAny.id, "APPROVED")).toMatchObject({ success: false })
    })
})
