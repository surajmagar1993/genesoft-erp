/** Shift rules (pure): when a shift runs on a day, and how a day's times compare with it */

import { zonedDateTime } from "@/lib/zoned-time"

export interface ShiftRule {
    startTime: string
    endTime: string
    graceMinutes: number
    breakMinutes: number
    /** Worked hours below this make a half day (null = never) */
    halfDayBelowHours: number | null
}

export const isClockTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

/** The shift's start and end on a day (yyyy-mm-dd) in the business's zone; an end at or before the start is the next day */
export function shiftWindow(s: Pick<ShiftRule, "startTime" | "endTime">, day: string, timeZone: string): { start: Date; end: Date } {
    const start = zonedDateTime(day, s.startTime, timeZone)
    let end = zonedDateTime(day, s.endTime, timeZone)
    if (end <= start) end = new Date(end.getTime() + 86_400_000)
    return { start, end }
}

/**
 * The day (yyyy-mm-dd) whose shift a check-in belongs to: of yesterday's, today's and tomorrow's occurrence, the one whose
 * start is nearest (a night-shift check-in after midnight belongs to the night before; one just before a midnight start to the next day)
 */
export function shiftDayFor(s: Pick<ShiftRule, "startTime" | "endTime">, today: string, at: Date, timeZone: string): string {
    const shift = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)
    const options = [shift(today, -1), today, shift(today, 1)]
    return options.reduce((best, d) => (Math.abs(shiftWindow(s, d, timeZone).start.getTime() - at.getTime()) < Math.abs(shiftWindow(s, best, timeZone).start.getTime() - at.getTime()) ? d : best), today)
}

/** Planned working hours of a shift (length less its break) */
export function shiftHours(s: Pick<ShiftRule, "startTime" | "endTime" | "breakMinutes">): number {
    const [sh, sm] = s.startTime.split(":").map(Number)
    const [eh, em] = s.endTime.split(":").map(Number)
    let mins = eh * 60 + em - (sh * 60 + sm)
    if (mins <= 0) mins += 24 * 60
    return Math.max(0, (mins - s.breakMinutes) / 60)
}

/**
 * Late and early minutes against the shift, and the day's status: HALF_DAY when worked hours fall below the shift's
 * half-day mark, else LATE when the check-in was after the grace period, else PRESENT. No shift: PRESENT, no marks.
 */
export function shiftMarks(
    s: ShiftRule | null,
    day: string,
    timeZone: string,
    t: { checkIn: Date | null; checkOut: Date | null; hours: number | null },
): { lateMinutes: number | null; earlyMinutes: number | null; status: "PRESENT" | "LATE" | "HALF_DAY" } {
    if (!s) return { lateMinutes: null, earlyMinutes: null, status: "PRESENT" }
    const { start, end } = shiftWindow(s, day, timeZone)
    const grace = s.graceMinutes * 60_000
    const lateMinutes = t.checkIn && t.checkIn.getTime() > start.getTime() + grace ? Math.round((t.checkIn.getTime() - start.getTime()) / 60_000) : t.checkIn ? 0 : null
    const earlyMinutes = t.checkOut && t.checkOut.getTime() < end.getTime() - grace ? Math.round((end.getTime() - t.checkOut.getTime()) / 60_000) : t.checkOut ? 0 : null
    const half = t.hours !== null && s.halfDayBelowHours !== null && t.hours < s.halfDayBelowHours
    return { lateMinutes, earlyMinutes, status: half ? "HALF_DAY" : lateMinutes ? "LATE" : "PRESENT" }
}
