import type { LeavePolicy, LeaveType } from "@prisma/client"

/**
 * Leave day counting (pure). shortcut: every calendar day counts, as payroll's loss of pay does today
 * (monthly salary ÷ days in the month); Phase 2 Step 3 adds the business's work week and holidays here and in payroll together.
 */

const DAY = 86_400_000

/** A yyyy-mm-dd date as UTC midnight; null when it isn't a real date */
export function parseLeaveDate(s: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
    const d = new Date(`${s}T00:00:00.000Z`)
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d
}

/** Days from start to end (both included); a half day counts 0.5 and must be a single day */
export function countLeaveDays(start: Date, end: Date, halfDay = false): number {
    const n = end < start ? 0 : Math.round((end.getTime() - start.getTime()) / DAY) + 1
    return halfDay ? (n === 1 ? 0.5 : 0) : n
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

/** Days given so far in a leave year: all of them (YEARLY), or a twelfth for each month started (MONTHLY) */
export function allowanceSoFar(t: { yearlyDays: number; accrual: "YEARLY" | "MONTHLY" }, year: number, today: Date): number {
    if (t.accrual === "YEARLY" || year < today.getUTCFullYear()) return t.yearlyDays
    if (year > today.getUTCFullYear()) return 0
    return Math.floor((t.yearlyDays * (today.getUTCMonth() + 1)) / 12 * 2) / 2
}
