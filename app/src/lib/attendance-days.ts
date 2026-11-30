/** Attendance day by day (pure, browser-safe): what each day was and the totals payroll pays on */

import { isWorkingDay, type WorkCalendar } from "@/lib/leave-days"

const DAY = 86_400_000

/** The calendar date (yyyy-mm-dd) an instant falls on in a time zone */
export function localDay(instant: Date, timeZone: string): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant)
}

/** yyyy-mm-dd as UTC midnight: how attendance and leave dates are stored */
export const dayDate = (day: string) => new Date(`${day}T00:00:00.000Z`)

/** Monday of the week a yyyy-mm-dd day is in */
export function weekStart(day: string): string {
    const d = dayDate(day)
    return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10)
}

export type DayKind = "WEEKEND" | "HOLIDAY" | "LEAVE" | "PRESENT" | "HALF_DAY" | "LATE" | "ABSENT" | "NOT_MARKED" | "UPCOMING"

export interface AttendanceDay {
    date: string
    kind: DayKind
    /** Holiday name or leave type name */
    label: string | null
    checkIn: string | null
    checkOut: string | null
    hours: number | null
    breakMinutes: number
    /** Against the shift: minutes late in, minutes early out (null when no shift applied) */
    lateMinutes: number | null
    earlyMinutes: number | null
    /** Leave covering the day: paid or not, and whether it is a half day */
    leave: { paid: boolean; half: boolean } | null
}

export interface AttendanceSummary {
    days: number
    weekends: number
    holidays: number
    present: number
    paidLeave: number
    unpaidLeave: number
    absent: number
    /** Days paid for: the period less unpaid leave and absences */
    payable: number
    hours: number
}

export interface AttendanceInputs {
    rows: { date: string; status: string; checkIn: string | null; checkOut: string | null; hours: number | null; breakMinutes: number; lateMinutes?: number | null; earlyMinutes?: number | null }[]
    /** Approved leaves overlapping the period */
    leaves: { start: string; end: string; days: number; paid: boolean; name: string | null }[]
    calendar: WorkCalendar
    holidayNames: Map<string, string>
    /** Today in the business's time zone (days after it are upcoming) */
    today: string
}

/** Each day from `from` to `to` (inclusive) and the period's totals */
export function attendancePeriod(from: string, to: string, i: AttendanceInputs): { days: AttendanceDay[]; summary: AttendanceSummary } {
    const byDate = new Map(i.rows.map((r) => [r.date, r]))
    const days: AttendanceDay[] = []
    const s: AttendanceSummary = { days: 0, weekends: 0, holidays: 0, present: 0, paidLeave: 0, unpaidLeave: 0, absent: 0, payable: 0, hours: 0 }
    for (let t = dayDate(from).getTime(); t <= dayDate(to).getTime(); t += DAY) {
        const d = new Date(t)
        const date = d.toISOString().slice(0, 10)
        const row = byDate.get(date)
        const lv = i.leaves.find((l) => l.start <= date && date <= l.end)
        const working = isWorkingDay(d, i.calendar)
        const holiday = i.holidayNames.get(date) ?? null
        const half = !!lv && lv.days === 0.5
        let kind: DayKind
        if (!working && !row) kind = i.calendar.holidays.has(date) ? "HOLIDAY" : "WEEKEND"
        else if (lv && !half) kind = "LEAVE"
        else if (row) kind = (["PRESENT", "HALF_DAY", "LATE", "ABSENT"].includes(row.status) ? row.status : row.status === "ON_LEAVE" ? "LEAVE" : row.status === "HOLIDAY" ? "HOLIDAY" : "PRESENT") as DayKind
        else if (date > i.today) kind = "UPCOMING"
        else kind = lv ? "LEAVE" : "NOT_MARKED"
        days.push({
            date, kind,
            label: kind === "HOLIDAY" ? holiday : lv ? lv.name : null,
            checkIn: row?.checkIn ?? null, checkOut: row?.checkOut ?? null, hours: row?.hours ?? null, breakMinutes: row?.breakMinutes ?? 0,
            lateMinutes: row?.lateMinutes ?? null, earlyMinutes: row?.earlyMinutes ?? null,
            leave: lv ? { paid: lv.paid, half } : null,
        })
        s.days++
        if (kind === "WEEKEND") s.weekends++
        if (kind === "HOLIDAY") s.holidays++
        if (lv && working) {
            const n = half ? 0.5 : 1
            if (lv.paid) s.paidLeave += n
            else s.unpaidLeave += n
        }
        if (kind === "PRESENT" || kind === "LATE") s.present += 1
        if (kind === "HALF_DAY") s.present += 0.5
        // A marked absence on a working day not covered by leave (payroll deducts the same)
        if (!lv && row?.status === "ABSENT") s.absent += 1
        if (!lv && row?.status === "HALF_DAY") s.absent += 0.5
        s.hours += row?.hours ?? 0
    }
    s.payable = s.days - s.unpaidLeave - s.absent
    s.hours = Math.round(s.hours * 100) / 100
    return { days, summary: s }
}
