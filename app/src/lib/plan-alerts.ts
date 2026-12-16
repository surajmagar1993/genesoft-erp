/**
 * When to tell a business about its trial or plan ending. Pure, safe in the
 * browser: the dashboard banner and the daily reminders share these rules.
 */
const DAY_MS = 86_400_000

/** Days the banner warns before a trial ends */
export const TRIAL_WARN_DAYS = 7
/** Days the "trial ended" banner keeps showing */
export const TRIAL_ENDED_SHOW_DAYS = 30
/** Reminder sent this many days before the trial ends */
export const TRIAL_REMIND_DAYS = 3

/** Whole days left, counted up (ends in 2.1 days = 3), 0 once ended */
export function daysLeft(endsAt: Date | string | number, now: number): number {
    return Math.max(0, Math.ceil((new Date(endsAt).getTime() - now) / DAY_MS))
}

export type PlanState = {
    plan: string
    isTrial: boolean
    trialEndsAt: Date | string | null
    renewalDate?: string | null
    compedByPlatform?: boolean
}

export type PlanBanner =
    | { kind: "trial-ending"; days: number }
    | { kind: "trial-ended" }
    | { kind: "renew"; by: Date }
    | null

/** What the dashboard banner says now, if anything */
export function planBanner(s: PlanState, graceDays: number, now: number = Date.now()): PlanBanner {
    if (s.isTrial && s.plan === "FREE" && s.trialEndsAt) {
        const end = new Date(s.trialEndsAt).getTime()
        if (end > now) {
            const days = daysLeft(end, now)
            return days <= TRIAL_WARN_DAYS ? { kind: "trial-ending", days } : null
        }
        return now - end < TRIAL_ENDED_SHOW_DAYS * DAY_MS ? { kind: "trial-ended" } : null
    }
    // A paid plan past its renewal date, still inside the grace days before it moves to Free
    if (s.plan !== "FREE" && !s.compedByPlatform && s.renewalDate) {
        const renewal = new Date(s.renewalDate).getTime()
        if (Number.isFinite(renewal) && renewal <= now) return { kind: "renew", by: new Date(renewal + graceDays * DAY_MS) }
    }
    return null
}

export type TrialReminder = "soon" | "ended"

/**
 * Which trial reminder is due: "soon" from TRIAL_REMIND_DAYS before the end,
 * "ended" for a week after it (a missed daily run still sends it once).
 */
export function trialReminderDue(trialEndsAt: Date | string, now: number): TrialReminder | null {
    const end = new Date(trialEndsAt).getTime()
    if (!Number.isFinite(end)) return null
    if (end <= now) return now - end < 7 * DAY_MS ? "ended" : null
    return daysLeft(end, now) <= TRIAL_REMIND_DAYS ? "soon" : null
}

/** Reminder sent this many days before a paid plan's period ends */
export const RENEWAL_REMIND_DAYS = 7

/**
 * Whether a paid plan's "renew by" reminder is due: from RENEWAL_REMIND_DAYS
 * before its renewal date until that date. Plans given by the platform and
 * businesses that scheduled a change themselves get none.
 */
export function renewalReminderDue(s: PlanState & { scheduledDowngrade?: unknown }, now: number): boolean {
    if (s.plan === "FREE" || s.compedByPlatform || s.scheduledDowngrade || !s.renewalDate) return false
    const renewal = new Date(s.renewalDate).getTime()
    if (!Number.isFinite(renewal) || renewal <= now) return false
    return daysLeft(renewal, now) <= RENEWAL_REMIND_DAYS
}
