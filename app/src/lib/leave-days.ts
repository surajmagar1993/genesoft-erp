import type { LeavePolicy, LeaveType } from "@prisma/client"

/**
 * Leave rules (pure, browser-safe). Leave days skip the business's weekend days and holidays
 * (HR Settings → Work week, Holidays); with none set, every calendar day counts.
 */

/** Weekend days (0 = Sunday … 6 = Saturday) and holiday dates (yyyy-mm-dd) */
export interface WorkCalendar {
    weekend: number[]
    holidays: Set<string>
}

export const isWorkingDay = (d: Date, cal?: WorkCalendar) =>
    !cal || (!cal.weekend.includes(d.getUTCDay()) && !cal.holidays.has(d.toISOString().slice(0, 10)))

const DAY = 86_400_000

/** A yyyy-mm-dd date as UTC midnight; null when it isn't a real date */
export function parseLeaveDate(s: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
    const d = new Date(`${s}T00:00:00.000Z`)
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d
}

/** Working days from start to end (both included); a half day counts 0.5 and must be a single working day */
export function countLeaveDays(start: Date, end: Date, halfDay = false, cal?: WorkCalendar): number {
    let n = 0
    for (let t = start.getTime(); t <= end.getTime(); t += DAY) if (isWorkingDay(new Date(t), cal)) n++
    if (halfDay) return start.getTime() === end.getTime() && n === 1 ? 0.5 : 0
    return n
}

/**
 * The old fixed type written alongside the business's own type, so code that still reads `leaves.type`
 * (payroll's loss of pay: only UNPAID is deducted) keeps working. Paid/unpaid decides first, so switching a type
 * between them can't leave the wrong marker. shortcut: other paid types are stored as CASUAL; payroll moves to leave types in Phase 2 Step 6.
 */
export function legacyTypeFor(t: Pick<LeavePolicy, "legacyType" | "isPaid">): LeaveType {
    if (!t.isPaid) return "UNPAID"
    return t.legacyType && t.legacyType !== "UNPAID" ? t.legacyType : "CASUAL"
}

/** The leave year a date falls in, named by the calendar year it starts in (startMonth 1–12; 1 = calendar year) */
export function leaveYearOf(date: Date, startMonth: number): number {
    const y = date.getUTCFullYear()
    return date.getUTCMonth() + 1 < startMonth ? y - 1 : y
}

/** First day of a leave year and of the next one (UTC) */
export function leaveYearRange(year: number, startMonth: number): { start: Date; end: Date } {
    return { start: new Date(Date.UTC(year, startMonth - 1, 1)), end: new Date(Date.UTC(year + 1, startMonth - 1, 1)) }
}

const halfDown = (n: number) => Math.floor(n * 2 + 1e-9) / 2
const monthIndex = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth()

/**
 * Days given in a leave year: all of them (YEARLY) or a twelfth for each month started so far (MONTHLY),
 * counted from the joining month in the year someone joins. Whole leave years in the past get everything they earned.
 */
export function allowanceFor(t: { yearlyDays: number; accrual: "YEARLY" | "MONTHLY" }, year: number, startMonth: number, joined: Date | null, today: Date): number {
    const { start, end } = leaveYearRange(year, startMonth)
    if (start > today || (joined && joined >= end)) return 0
    const from = Math.max(monthIndex(start), joined ? monthIndex(joined) : -Infinity)
    const to = t.accrual === "MONTHLY" ? Math.min(monthIndex(end) - 1, monthIndex(today)) : monthIndex(end) - 1
    const months = Math.max(0, to - from + 1)
    return halfDown((t.yearlyDays * months) / 12)
}

export interface BalanceFigures {
    /** Unused days brought from the previous leave year (up to the type's carry forward) */
    carried: number
    /** Days given this leave year so far */
    given: number
    /** Adjustments by hand this leave year (+/-) */
    adjusted: number
    used: number
    pending: number
    available: number
}

/**
 * One leave type's balance for one employee in a leave year. `taken` and `adjustments` are the employee's, each tagged
 * with its leave year; earlier years are walked through for carry forward, but never before `trackedFrom` (the leave year
 * the type was set up in: earlier balances come in as OPENING adjustments) and at most 10 years back. Pending days
 * count against the carry, so the same days can't be booked in two years.
 */
export function leaveBalance(
    t: { yearlyDays: number; accrual: "YEARLY" | "MONTHLY"; carryForwardDays: number },
    year: number,
    o: { startMonth: number; joined: Date | null; today: Date; trackedFrom: number; taken: { year: number; status: string; days: number }[]; adjustments: { year: number; days: number }[] },
): BalanceFigures {
    const sum = (xs: { days: number }[]) => xs.reduce((a, x) => a + x.days, 0)
    const first = Math.min(year, Math.max(o.trackedFrom, o.joined ? leaveYearOf(o.joined, o.startMonth) : o.trackedFrom, year - 10))
    let carried = 0
    for (let y = first; ; y++) {
        const given = allowanceFor(t, y, o.startMonth, o.joined, o.today)
        const adjusted = sum(o.adjustments.filter((a) => a.year === y))
        const used = sum(o.taken.filter((x) => x.year === y && x.status === "APPROVED"))
        const pending = sum(o.taken.filter((x) => x.year === y && x.status === "PENDING"))
        if (y === year) return { carried, given, adjusted, used, pending, available: halfDown(carried + given + adjusted - used - pending) }
        carried = Math.min(Math.max(0, carried + given + adjusted - used - pending), t.carryForwardDays)
    }
}

/** "2026", or "2026–27" when the leave year doesn't start in January */
export function leaveYearLabel(year: number, startMonth: number): string {
    return startMonth === 1 ? String(year) : `${year}–${String(year + 1).slice(2)}`
}
