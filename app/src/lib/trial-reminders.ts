import { Resend } from "resend"
import { prisma } from "@/lib/prisma"
import { appUrl } from "@/lib/app-url"
import { PLATFORM } from "@/lib/constants/platform"
import { reportCaught } from "@/lib/error-reporting"
import { wrapEmailHtml } from "@/lib/email-template-engine"
import { patchTenantSettings } from "@/lib/tenant-settings-lock"
import { daysLeft, renewalReminderDue, trialReminderDue, TRIAL_REMIND_DAYS, type TrialReminder } from "@/lib/plan-alerts"
import { RENEWAL_GRACE_DAYS } from "@/lib/plan-change"

export const PLANS_PATH = "/settings/plans"
export const BILLING_PATH = "/settings?tab=billing"
const DAY_MS = 86_400_000

const day = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })

function message(kind: TrialReminder, endsAt: Date, now: number) {
    if (kind === "soon") {
        const n = daysLeft(endsAt, now)
        return {
            title: `Your free trial ends in ${n} ${n === 1 ? "day" : "days"}`,
            text: `Your trial ends on ${day(endsAt)}. Choose a plan to keep the modules you use; otherwise the business moves to the Free plan. Your data is kept either way.`,
        }
    }
    return {
        title: "Your free trial has ended",
        text: `Your trial ended on ${day(endsAt)} and the business is on the Free plan now. Your data is kept. Choose a plan to get the other modules back.`,
    }
}

/**
 * Daily: tells a trial business's active admins, once each, when its trial is
 * about to end (TRIAL_REMIND_DAYS before) and when it has ended: a bell
 * notification and an email. The reminder is claimed in
 * tenants.settings.trialReminders first, so it is never sent twice. Never throws.
 */
export async function sendTrialReminders(now: Date = new Date()): Promise<{ sent: number; failed: number }> {
    let sent = 0
    let failed = 0
    try {
        const t0 = now.getTime()
        const tenants = await prisma.tenant.findMany({
            where: {
                isActive: true,
                isTrial: true,
                plan: "FREE",
                trialEndsAt: { gt: new Date(t0 - 7 * DAY_MS), lte: new Date(t0 + TRIAL_REMIND_DAYS * DAY_MS) },
            },
            select: { id: true, name: true, trialEndsAt: true },
        })
        for (const t of tenants) {
            try {
                const kind = trialReminderDue(t.trialEndsAt!, t0)
                if (!kind) continue
                let claimed = false
                await patchTenantSettings(t.id, (s) => {
                    const done = (s.trialReminders || {}) as Record<string, unknown>
                    // Ended already: the "ends soon" note is no longer worth sending
                    if (done[kind] || (kind === "soon" && done.ended)) return s
                    claimed = true
                    return { ...s, trialReminders: { ...done, [kind]: now.toISOString() } }
                })
                if (!claimed) continue

                const admins = await prisma.user.findMany({
                    where: { tenantId: t.id, role: "ADMIN", isActive: true },
                    select: { id: true, email: true },
                })
                if (admins.length === 0) continue
                const { title, text } = message(kind, t.trialEndsAt!, t0)
                await prisma.notification.createMany({
                    data: admins.map((a) => ({ type: "system", title, description: text, link: PLANS_PATH, userId: a.id, tenantId: t.id })),
                })
                await emailAdmins(t.id, t.name, admins.map((a) => a.email), title, text, "Choose a plan", PLANS_PATH)
                sent++
            } catch (err) {
                failed++
                await reportCaught(err, "sendTrialReminders", { tenantId: t.id })
            }
        }
    } catch (err) {
        failed++
        await reportCaught(err, "sendTrialReminders")
    }
    return { sent, failed }
}

async function emailAdmins(tenantId: string, tenantName: string, emails: string[], title: string, text: string, button: string, path: string) {
    try {
        const apiKey = process.env.RESEND_API_KEY
        const domain = process.env.RESEND_DOMAIN
        const to = [...new Set(emails.filter(Boolean))].slice(0, 5)
        if (!apiKey || !domain || to.length === 0) return
        const url = `${appUrl()}${path}`
        const html = wrapEmailHtml({
            title,
            previewText: `${tenantName}: ${title.toLowerCase()}`,
            bodyContent: `<p style="margin:0 0 12px">${text}</p>`,
            actionButton: { label: button, url },
        })
        const { error } = await new Resend(apiKey).emails.send({
            from: `${PLATFORM.productName} Billing <billing@${domain}>`,
            replyTo: PLATFORM.email,
            to,
            subject: `${title}: ${tenantName}`,
            html,
            text: `${title}\n\n${text}\n\n${button}: ${url}`,
        })
        if (error) throw new Error(error.message)
    } catch (err) {
        await reportCaught(err, "trialReminderEmail", { tenantId })
    }
}

const planName = (plan: string) => plan.charAt(0) + plan.slice(1).toLowerCase()

/**
 * Daily: plans are paid one period at a time and don't renew by themselves, so
 * RENEWAL_REMIND_DAYS before a paid plan's renewal date its active admins get a
 * bell notification and an email asking them to renew (once per renewal date,
 * claimed in tenants.settings.renewalReminders first). Never throws.
 */
export async function sendRenewalReminders(now: Date = new Date()): Promise<{ sent: number; failed: number }> {
    let sent = 0
    let failed = 0
    try {
        const t0 = now.getTime()
        const tenants = await prisma.tenant.findMany({
            where: { isActive: true, plan: { not: "FREE" } },
            select: { id: true, name: true, plan: true, isTrial: true, trialEndsAt: true, settings: true },
        })
        for (const t of tenants) {
            try {
                const sub = (((t.settings as Record<string, unknown> | null) || {}).subscription || {}) as Record<string, unknown>
                const renewalDate = typeof sub.renewalDate === "string" ? sub.renewalDate : null
                const state = { plan: t.plan, isTrial: t.isTrial, trialEndsAt: t.trialEndsAt, renewalDate, compedByPlatform: Boolean(sub.compedByPlatform), scheduledDowngrade: sub.scheduledDowngrade }
                if (!renewalDate || !renewalReminderDue(state, t0)) continue
                let claimed = false
                await patchTenantSettings(t.id, (s) => {
                    const done = (s.renewalReminders || {}) as Record<string, unknown>
                    if (done[renewalDate]) return s
                    claimed = true
                    return { ...s, renewalReminders: { [renewalDate]: now.toISOString() } }
                })
                if (!claimed) continue

                const admins = await prisma.user.findMany({
                    where: { tenantId: t.id, role: "ADMIN", isActive: true },
                    select: { id: true, email: true },
                })
                if (admins.length === 0) continue
                const ends = new Date(renewalDate)
                const n = daysLeft(ends, t0)
                const title = `Renew your ${planName(t.plan)} plan by ${day(ends)}`
                const text = `The paid period of your ${planName(t.plan)} plan ends in ${n} ${n === 1 ? "day" : "days"}, on ${day(ends)}. Plans don't renew by themselves: pay for the next period in Settings → Billing to keep it. If it isn't renewed, the business moves to the Free plan ${RENEWAL_GRACE_DAYS} days after that date. Your data is kept either way.`
                await prisma.notification.createMany({
                    data: admins.map((a) => ({ type: "system", title, description: text, link: BILLING_PATH, userId: a.id, tenantId: t.id })),
                })
                await emailAdmins(t.id, t.name, admins.map((a) => a.email), title, text, "Renew plan", BILLING_PATH)
                sent++
            } catch (err) {
                failed++
                await reportCaught(err, "sendRenewalReminders", { tenantId: t.id })
            }
        }
    } catch (err) {
        failed++
        await reportCaught(err, "sendRenewalReminders")
    }
    return { sent, failed }
}

/**
 * The first time an admin of a business on its free trial signs in, they see
 * Choose your plan once (remembered in settings.subscription.planPrompted, so
 * it never shows again for that business). Returns where to send them, or null.
 * Never throws: sign-in goes on to the dashboard if this fails.
 */
export async function planPromptPath(userId: string, now: Date = new Date()): Promise<string | null> {
    try {
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, tenantId: true } })
        if (user?.role !== "ADMIN" || !user.tenantId) return null
        const tenant = await prisma.tenant.findUnique({ where: { id: user.tenantId }, select: { plan: true, isTrial: true, trialEndsAt: true } })
        if (!tenant || tenant.plan !== "FREE" || !tenant.isTrial || !tenant.trialEndsAt || tenant.trialEndsAt <= now) return null
        let claimed = false
        await patchTenantSettings(user.tenantId, (s) => {
            const sub = (s.subscription || {}) as Record<string, unknown>
            if (sub.planPrompted) return s
            claimed = true
            return { ...s, subscription: { ...sub, planPrompted: now.toISOString() } }
        })
        return claimed ? PLANS_PATH : null
    } catch (err) {
        await reportCaught(err, "planPromptPath", { userId })
        return null
    }
}
