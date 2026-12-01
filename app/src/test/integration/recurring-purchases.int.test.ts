import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { listRecurringPurchases, saveRecurringPurchase, setRecurringPurchaseStatus, deleteRecurringPurchase } from "@/app/actions/finance/recurring-purchases"
import { runSchedule, runDueRecurringPurchases } from "@/lib/recurring-purchases"
import { businessToday } from "@/lib/attendance"
import { actAs, addUser, createTestTenant } from "./helpers"

describe("recurring bills and expenses (Phase 6 Step 3)", () => {
    it("each run day makes one draft to check, catches up missed days, stops after the end day", async () => {
        const { tenant, user } = await createTestTenant({ country: "AE", currency: "AED" })
        actAs(user)
        const { today } = await businessToday(tenant.id)
        const v = await prisma.contact.create({ data: { tenantId: tenant.id, displayName: "Landlord LLC" } })
        const rent = await prisma.account.create({ data: { tenantId: tenant.id, code: "5200", name: "Rent", type: "EXPENSE" } as never })

        expect(await saveRecurringPurchase(null, { kind: "BILL", name: "Office rent", frequency: "MONTHLY", firstRunDate: "2020-01-01", contactId: v.id, lines: [{ description: "Rent", quantity: 1, unitPrice: 1000, taxPercent: 5 }] })).toMatchObject({ success: false, error: expect.stringMatching(/past/) })
        expect(await saveRecurringPurchase(null, { kind: "BILL", name: "No vendor", frequency: "MONTHLY", firstRunDate: today, lines: [{ description: "Rent", quantity: 1, unitPrice: 1000, taxPercent: 5 }] })).toMatchObject({ success: false, error: expect.stringMatching(/vendor/) })
        const billSched = unwrap(await saveRecurringPurchase(null, { kind: "BILL", name: "Office rent", frequency: "MONTHLY", firstRunDate: today, contactId: v.id, dueDays: 7, lines: [{ description: "Rent", quantity: 1, unitPrice: 1000, taxPercent: 5 }] })).id

        // The daily job: one draft bill dated today, due in 7 days, the person who set it up is told
        const r = await runDueRecurringPurchases()
        expect(r.drafts).toBeGreaterThanOrEqual(1)
        const drafts = await prisma.bill.findMany({ where: { tenantId: tenant.id } })
        expect(drafts.map((b) => [b.status, Number(b.total), b.billDate.toISOString().slice(0, 10)])).toEqual([["DRAFT", 1050, today]])
        expect(await prisma.journalEntry.count({ where: { tenantId: tenant.id } })).toBe(0) // nothing in the books
        expect(await prisma.notification.count({ where: { tenantId: tenant.id, userId: user.id } })).toBe(1)
        // Running again the same day makes nothing more
        expect((await runSchedule(billSched, today)).made).toBe(0)
        expect(await prisma.bill.count({ where: { tenantId: tenant.id } })).toBe(1)

        // Catching up missed days (a job that didn't run for three months), and stopping after the end day
        const expSched = unwrap(await saveRecurringPurchase(null, { kind: "EXPENSE", name: "Internet", frequency: "MONTHLY", firstRunDate: today, endDate: "2099-01-01", title: "Internet line", category: "Utilities", accountId: rent.id, amount: 300, taxAmount: 15 })).id
        await prisma.recurringPurchase.update({ where: { id: expSched }, data: { nextRunDate: new Date("2026-01-15T00:00:00Z"), endDate: new Date("2026-03-20T00:00:00Z") } })
        expect((await runSchedule(expSched, "2026-06-01")).made).toBe(3) // 15 Jan, 15 Feb, 15 Mar
        const exps = await prisma.expense.findMany({ where: { tenantId: tenant.id }, orderBy: { expenseDate: "asc" } })
        expect(exps.map((e) => [e.status, Number(e.totalAmount), e.expenseDate.toISOString().slice(0, 10)])).toEqual([["PENDING_APPROVAL", 315, "2026-01-15"], ["PENDING_APPROVAL", 315, "2026-02-15"], ["PENDING_APPROVAL", 315, "2026-03-15"]])
        expect((await prisma.recurringPurchase.findUniqueOrThrow({ where: { id: expSched } })).status).toBe("STOPPED")

        // A run day in a locked period is skipped (nothing may be dated there), the schedule moves on
        const locked = unwrap(await saveRecurringPurchase(null, { kind: "EXPENSE", name: "Locked one", frequency: "MONTHLY", firstRunDate: today, title: "x", category: "Utilities", accountId: rent.id, amount: 10 })).id
        await prisma.recurringPurchase.update({ where: { id: locked }, data: { nextRunDate: new Date("2026-01-10T00:00:00Z") } })
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { books: { lockDate: "2026-01-31" } } as never } })
        expect(await runSchedule(locked, "2026-02-15")).toMatchObject({ made: 1, skippedLocked: 1 }) // 10 Jan skipped, 10 Feb made
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: {} as never } })
        // A deleted account pauses the schedule and tells whoever set it up, instead of failing every day
        const gone = await prisma.account.create({ data: { tenantId: tenant.id, code: "5300", name: "Temp", type: "EXPENSE" } as never })
        const broken = unwrap(await saveRecurringPurchase(null, { kind: "EXPENSE", name: "Broken", frequency: "MONTHLY", firstRunDate: today, title: "x", category: "Utilities", accountId: gone.id, amount: 10 })).id
        await prisma.account.delete({ where: { id: gone.id } })
        expect(await runSchedule(broken, today)).toMatchObject({ made: 0 })
        expect((await prisma.recurringPurchase.findUniqueOrThrow({ where: { id: broken } })).status).toBe("PAUSED")
        expect(await prisma.notification.count({ where: { tenantId: tenant.id, title: { contains: "Broken" } } })).toBe(1)
        // Editing can't move the next draft into the past
        expect(await saveRecurringPurchase(billSched, { kind: "BILL", name: "Office rent", frequency: "MONTHLY", firstRunDate: "2020-01-01", contactId: v.id, lines: [{ description: "Rent", quantity: 1, unitPrice: 1000, taxPercent: 5 }] })).toMatchObject({ success: false, error: expect.stringMatching(/past/) })

        // Pause / resume: a resumed schedule doesn't make drafts for the days it was paused
        unwrap(await setRecurringPurchaseStatus(billSched, "PAUSED"))
        expect((await runSchedule(billSched, "2099-01-01")).made).toBe(0)
        await prisma.recurringPurchase.update({ where: { id: billSched }, data: { nextRunDate: new Date("2025-01-01T00:00:00Z") } })
        unwrap(await setRecurringPurchaseStatus(billSched, "ACTIVE"))
        expect((await prisma.recurringPurchase.findUniqueOrThrow({ where: { id: billSched } })).nextRunDate.toISOString().slice(0, 10)).toBe(today)
        expect(unwrap(await listRecurringPurchases()).map((s) => [s.name, s.status, s.amount])).toEqual(expect.arrayContaining([["Office rent", "ACTIVE", 1050], ["Internet", "STOPPED", 315], ["Broken", "PAUSED", 10]]))

        // Deleting is for managers; drafts already made stay; other businesses see nothing
        const staff = await addUser(tenant.id, "USER")
        actAs(staff)
        expect(await deleteRecurringPurchase(billSched)).toMatchObject({ success: false })
        actAs(user)
        unwrap(await deleteRecurringPurchase(billSched))
        expect(await prisma.bill.count({ where: { tenantId: tenant.id } })).toBe(1)
        const other = await createTestTenant()
        actAs(other.user)
        expect(unwrap(await listRecurringPurchases())).toEqual([])
        expect(await setRecurringPurchaseStatus(expSched, "ACTIVE")).toMatchObject({ success: false })
    })
})
