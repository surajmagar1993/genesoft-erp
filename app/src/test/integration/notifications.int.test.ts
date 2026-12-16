import { afterEach, describe, expect, it, vi } from "vitest"

// gate() tells approvers after the response (next/server's after): collect those callbacks and run them by hand
const afterQueue = vi.hoisted(() => [] as (() => unknown)[])
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { afterQueue.push(fn) } }))
const flushAfter = async () => { while (afterQueue.length) await afterQueue.shift()!() }

import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { getNotifications, listNotifications, markAllAsRead, markNotificationAsRead } from "@/app/actions/notifications"
import { convertLeadToDeal, createLead } from "@/app/actions/crm/leads"
import { createBill } from "@/app/actions/finance/bills"
import { decideApproval, saveApprovalRule } from "@/app/actions/approvals"
import { actAs, addUser, createTestTenant } from "./helpers"

afterEach(() => vi.restoreAllMocks())

const note = (tenantId: string, userId: string, i: number, isRead = false) =>
    ({ tenantId, userId, type: "system", title: `Note ${i}`, isRead, createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)) })

describe("notifications bell and page", () => {
    it("counts every unread one (not just the newest 20) and only ever shows or changes the member's own", async () => {
        const { tenant, user } = await createTestTenant()
        const colleague = await addUser(tenant.id, "USER")
        const other = await createTestTenant()
        await prisma.notification.createMany({ data: [
            ...Array.from({ length: 25 }, (_, i) => note(tenant.id, user.id, i)),
            note(tenant.id, user.id, 30, true), note(tenant.id, user.id, 31, true),
            note(tenant.id, colleague.id, 40), note(other.tenant.id, other.user.id, 50),
        ] })
        actAs(user)
        const bell = unwrap(await getNotifications())
        expect(bell.items).toHaveLength(20)
        expect(bell.unread).toBe(25)
        expect(bell.items[0].title).toBe("Note 31") // newest first
        expect(bell.items.every((n) => n.user_id === user.id)).toBe(true)

        const p1 = unwrap(await listNotifications(1))
        expect([p1.total, p1.items.length, p1.unread]).toEqual([27, 25, 25])
        expect(unwrap(await listNotifications(2)).items.map((n) => n.title)).toEqual(["Note 1", "Note 0"])
        expect(unwrap(await listNotifications(1, true)).total).toBe(25)

        // Someone else's notification can't be marked read, in this business or another
        const theirs = await prisma.notification.findFirstOrThrow({ where: { userId: colleague.id } })
        const otherBiz = await prisma.notification.findFirstOrThrow({ where: { userId: other.user.id } })
        unwrap(await markNotificationAsRead(theirs.id))
        unwrap(await markNotificationAsRead(otherBiz.id))
        expect(await markNotificationAsRead("'; drop")).toMatchObject({ success: false })
        const mine = bell.items.find((n) => !n.is_read)!
        unwrap(await markNotificationAsRead(mine.id))
        expect(unwrap(await getNotifications()).unread).toBe(24)
        unwrap(await markAllAsRead())
        expect(unwrap(await getNotifications()).unread).toBe(0)
        expect(await prisma.notification.count({ where: { isRead: false, userId: { in: [colleague.id, other.user.id] } } })).toBe(2)
    })

    it("converting a lead notifies after it's saved, and a failed notice doesn't undo the conversion", async () => {
        const { tenant, user } = await createTestTenant()
        actAs(user)
        const lead = (k: string) => createLead({ title: k, contact_name: `Ravi ${k}`, email: `${k.replace(" ", "").toLowerCase()}@example.test`, phone: "", source: "", status: "NEW", score: 0, assigned_to: "", notes: "" })
        const a = await lead("Lead A")
        unwrap(await convertLeadToDeal(a.id!))
        expect(await prisma.notification.count({ where: { tenantId: tenant.id, userId: user.id, title: "Lead converted" } })).toBe(1)

        const b = await lead("Lead B")
        vi.spyOn(prisma.notification, "create").mockRejectedValueOnce(new Error("notice failed"))
        const res = unwrap(await convertLeadToDeal(b.id!))
        expect(await prisma.lead.findUniqueOrThrow({ where: { id: b.id! } })).toMatchObject({ status: "CONVERTED", convertedTo: res.dealId })
    })

    it("an approval request tells the people who can decide each level, never the submitter", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "AE", currency: "AED" })
        const manager = await addUser(tenant.id, "MANAGER")
        const staff = await addUser(tenant.id, "USER")
        actAs(admin)
        unwrap(await saveApprovalRule(null, { docType: "BILL", minAmount: 1000, steps: [{ approver: "MODULE_MANAGER" }, { approver: "ADMIN" }] }))
        const v = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Supplier Co" } })
        const waiting = (userId: string) => prisma.notification.count({ where: { tenantId: tenant.id, userId, title: { contains: "waiting for your approval" } } })

        actAs(staff)
        const big = unwrap(await createBill({
            contactId: v.id, billNumber: "B-1", status: "OPEN", billDate: new Date(), dueDate: new Date(), subtotal: 5000, taxAmount: 0, discount: 0, total: 5000, currencyCode: "AED",
            items: [{ productId: null, description: "Supplies", hsnSacCode: "", quantity: 1, unitPrice: 5000, taxPercent: 0, taxAmount: 0, lineTotal: 5000 }],
        } as never))!
        expect(big.status).toBe("DRAFT")
        await flushAfter()
        // Level 1 (a manager of Finance): the manager and the admin; the staff member who submitted it hears nothing
        expect([await waiting(manager.id), await waiting(admin.id), await waiting(staff.id)]).toEqual([1, 1, 0])
        const n = await prisma.notification.findFirstOrThrow({ where: { userId: manager.id, title: { contains: "waiting" } } })
        expect(n).toMatchObject({ link: "/approvals", title: "A bill is waiting for your approval" })

        // Level 2 (any admin): the admin is told it's their turn
        const req = (await prisma.approvalRequest.findFirstOrThrow({ where: { tenantId: tenant.id, docId: big.id } })).id
        actAs(manager)
        unwrap(await decideApproval(req, "APPROVED"))
        expect([await waiting(manager.id), await waiting(admin.id)]).toEqual([1, 2])
    })
})
