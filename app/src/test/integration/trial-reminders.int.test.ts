import { beforeEach, describe, expect, it, vi } from "vitest"

const sent: { to: string[]; subject: string }[] = []
vi.mock("resend", () => ({
    Resend: class {
        emails = { send: async (msg: (typeof sent)[number]) => (sent.push(msg), { error: null }) }
    },
}))

import { prisma } from "@/lib/prisma"
import { planPromptPath, sendRenewalReminders, sendTrialReminders } from "@/lib/trial-reminders"
import { addUser, createTestTenant } from "./helpers"

const DAY = 86_400_000

async function trialBusiness(endsIn: number) {
    const { tenant, user } = await createTestTenant({ plan: "FREE", trialDays: 15 })
    await prisma.tenant.update({ where: { id: tenant.id }, data: { trialEndsAt: new Date(Date.now() + endsIn) } })
    const manager = await addUser(tenant.id, "MANAGER")
    return { tenant, admin: user, manager }
}
const notes = (tenantId: string) => prisma.notification.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } })

describe("trial reminders", () => {
    beforeEach(() => {
        sent.length = 0
        process.env.RESEND_API_KEY = "re_test"
        process.env.RESEND_DOMAIN = "genesoftinfotech.com"
    })

    it("tells the admins 3 days before the end, once, and again when it has ended", async () => {
        const early = await trialBusiness(5 * DAY)
        const { tenant, admin } = await trialBusiness(2.5 * DAY)

        await sendTrialReminders()
        await sendTrialReminders()
        expect(await notes(early.tenant.id)).toHaveLength(0)
        const soon = await notes(tenant.id)
        expect(soon.map((n) => [n.userId, n.title, n.link])).toEqual([[admin.id, "Your free trial ends in 3 days", "/settings/plans"]])
        expect(sent.filter((m) => m.to.includes(admin.email))).toHaveLength(1)

        // Four days later the trial has ended: one more note, never the "soon" one again
        await sendTrialReminders(new Date(Date.now() + 4 * DAY))
        await sendTrialReminders(new Date(Date.now() + 4 * DAY))
        expect((await notes(tenant.id)).map((n) => n.title)).toEqual(["Your free trial ends in 3 days", "Your free trial has ended"])
    })

    it("leaves paid businesses and long-ended trials alone", async () => {
        const paid = await trialBusiness(DAY)
        await prisma.tenant.update({ where: { id: paid.tenant.id }, data: { plan: "PRO" } })
        const old = await trialBusiness(-10 * DAY)
        await sendTrialReminders()
        expect(await notes(paid.tenant.id)).toHaveLength(0)
        expect(await notes(old.tenant.id)).toHaveLength(0)
    })

    it("sends a new trial's admin to Choose your plan once, never other members", async () => {
        const { tenant, admin, manager } = await trialBusiness(14 * DAY)
        expect(await planPromptPath(manager.id)).toBeNull()
        expect(await planPromptPath(admin.id)).toBe("/settings/plans")
        expect(await planPromptPath(admin.id)).toBeNull()
        const second = await addUser(tenant.id, "ADMIN")
        expect(await planPromptPath(second.id)).toBeNull()

        const paid = await createTestTenant({ plan: "PRO" })
        expect(await planPromptPath(paid.user.id)).toBeNull()
    })
})

describe("renewal reminders", () => {
    beforeEach(() => {
        sent.length = 0
        process.env.RESEND_API_KEY = "re_test"
        process.env.RESEND_DOMAIN = "genesoftinfotech.com"
    })

    async function paidBusiness(renewsIn: number, extra: Record<string, unknown> = {}) {
        const { tenant, user } = await createTestTenant({ plan: "FREE", trialDays: 15 })
        const renewalDate = new Date(Date.now() + renewsIn).toISOString()
        await prisma.tenant.update({
            where: { id: tenant.id },
            data: { plan: "PRO", isTrial: false, settings: { subscription: { billingCycle: "MONTHLY", renewalDate, ...extra } } },
        })
        await addUser(tenant.id, "MANAGER")
        return { tenant, admin: user, renewalDate }
    }

    it("asks the admins to renew 7 days before, once per renewal date", async () => {
        const due = await paidBusiness(5 * DAY)
        const early = await paidBusiness(10 * DAY)
        const comped = await paidBusiness(2 * DAY, { compedByPlatform: true })
        const leaving = await paidBusiness(2 * DAY, { scheduledDowngrade: { targetPlan: "FREE", effectiveDate: new Date(Date.now() + 2 * DAY).toISOString() } })

        await sendRenewalReminders()
        await sendRenewalReminders()
        const got = await notes(due.tenant.id)
        expect(got.map((n) => [n.userId, n.link])).toEqual([[due.admin.id, "/settings?tab=billing"]])
        expect(got[0].title).toMatch(/^Renew your Pro plan by /)
        expect(sent.filter((m) => m.to.includes(due.admin.email))).toHaveLength(1)
        for (const t of [early, comped, leaving]) expect(await notes(t.tenant.id)).toHaveLength(0)

        // Renewed: a new renewal date gets its own reminder when it comes near
        const next = new Date(Date.now() + 35 * DAY).toISOString()
        await prisma.tenant.update({ where: { id: due.tenant.id }, data: { settings: { subscription: { billingCycle: "MONTHLY", renewalDate: next }, renewalReminders: { [due.renewalDate]: "x" } } } })
        await sendRenewalReminders(new Date(Date.now() + 30 * DAY))
        expect(await notes(due.tenant.id)).toHaveLength(2)
    })
})
