import { describe, expect, it } from "vitest"
import { daysLeft, planBanner, renewalReminderDue, trialReminderDue } from "@/lib/plan-alerts"

const DAY = 86_400_000
const now = Date.UTC(2026, 11, 16, 10)
const trial = (endsIn: number) => ({ plan: "FREE", isTrial: true, trialEndsAt: new Date(now + endsIn) })

describe("plan alerts", () => {
    it("counts days left upwards and stops at 0", () => {
        expect(daysLeft(now + 2.1 * DAY, now)).toBe(3)
        expect(daysLeft(now + DAY, now)).toBe(1)
        expect(daysLeft(now - DAY, now)).toBe(0)
    })

    it("warns in the last 7 days of a trial, then says it ended for 30 days", () => {
        expect(planBanner(trial(10 * DAY), 3, now)).toBeNull()
        expect(planBanner(trial(7 * DAY), 3, now)).toEqual({ kind: "trial-ending", days: 7 })
        expect(planBanner(trial(3 * 3600_000), 3, now)).toEqual({ kind: "trial-ending", days: 1 })
        expect(planBanner(trial(-DAY), 3, now)).toEqual({ kind: "trial-ended" })
        expect(planBanner(trial(-31 * DAY), 3, now)).toBeNull()
    })

    it("says nothing once a paid plan is chosen, and asks to renew a lapsed one in its grace days", () => {
        expect(planBanner({ ...trial(2 * DAY), plan: "PRO" }, 3, now)).toBeNull()
        const renewalDate = new Date(now - DAY).toISOString()
        expect(planBanner({ plan: "PRO", isTrial: false, trialEndsAt: null, renewalDate }, 3, now)).toEqual({ kind: "renew", by: new Date(now - DAY + 3 * DAY) })
        expect(planBanner({ plan: "PRO", isTrial: false, trialEndsAt: null, renewalDate, compedByPlatform: true }, 3, now)).toBeNull()
        expect(planBanner({ plan: "PRO", isTrial: false, trialEndsAt: null, renewalDate: new Date(now + DAY).toISOString() }, 3, now)).toBeNull()
    })

    it("sends the reminder 3 days before and for a week after the end", () => {
        expect(trialReminderDue(new Date(now + 4 * DAY), now)).toBeNull()
        expect(trialReminderDue(new Date(now + 3 * DAY), now)).toBe("soon")
        expect(trialReminderDue(new Date(now + 3600_000), now)).toBe("soon")
        expect(trialReminderDue(new Date(now - 3600_000), now)).toBe("ended")
        expect(trialReminderDue(new Date(now - 8 * DAY), now)).toBeNull()
    })
})

describe("renewalReminderDue", () => {
    const at = (days: number) => new Date(now + days * 86_400_000).toISOString()
    it("is due from 7 days before the renewal date until it", () => {
        expect(renewalReminderDue({ plan: "PRO", isTrial: false, trialEndsAt: null, renewalDate: at(7) }, now)).toBe(true)
        expect(renewalReminderDue({ plan: "PRO", isTrial: false, trialEndsAt: null, renewalDate: at(8) }, now)).toBe(false)
        expect(renewalReminderDue({ plan: "PRO", isTrial: false, trialEndsAt: null, renewalDate: at(-1) }, now)).toBe(false)
    })
    it("skips free, platform-given and already-changing plans", () => {
        expect(renewalReminderDue({ plan: "FREE", isTrial: false, trialEndsAt: null, renewalDate: at(2) }, now)).toBe(false)
        expect(renewalReminderDue({ plan: "PRO", isTrial: false, trialEndsAt: null, renewalDate: at(2), compedByPlatform: true }, now)).toBe(false)
        expect(renewalReminderDue({ plan: "PRO", isTrial: false, trialEndsAt: null, renewalDate: at(2), scheduledDowngrade: { targetPlan: "BASIC" } }, now)).toBe(false)
    })
})
