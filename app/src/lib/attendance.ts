import { prisma } from "@/lib/prisma"
import { tenantTimeZone } from "@/lib/timezone"
import { workCalendar } from "@/lib/leave-types"
import { attendancePeriod, dayDate, localDay, type AttendanceDay, type AttendanceSummary } from "@/lib/attendance-days"

/** Today's date (yyyy-mm-dd) where the business is, and its time zone */
export async function businessToday(tenantId: string): Promise<{ today: string; timeZone: string }> {
    const timeZone = await tenantTimeZone(tenantId)
    return { today: localDay(new Date(), timeZone), timeZone }
}

const hhmm = (d: Date | null, timeZone: string) =>
    d ? new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d) : null

/** One employee's days from `from` to `to` (yyyy-mm-dd, inclusive) with the period's totals */
export async function employeeAttendance(tenantId: string, employeeId: string, from: string, to: string): Promise<{ days: AttendanceDay[]; summary: AttendanceSummary; today: string }> {
    const [{ today, timeZone }, rows, leaves, calendar, holidays] = await Promise.all([
        businessToday(tenantId),
        prisma.attendance.findMany({ where: { tenantId, employeeId, date: { gte: dayDate(from), lte: dayDate(to) } } }),
        prisma.leave.findMany({
            where: { tenantId, employeeId, status: "APPROVED", startDate: { lte: dayDate(to) }, endDate: { gte: dayDate(from) } },
            select: { startDate: true, endDate: true, days: true, type: true, leaveType: { select: { name: true, isPaid: true } } },
        }),
        workCalendar(tenantId, dayDate(from), dayDate(to)),
        prisma.holiday.findMany({ where: { tenantId, isOptional: false, date: { gte: dayDate(from), lte: dayDate(to) } }, select: { date: true, name: true } }),
    ])
    const out = attendancePeriod(from, to, {
        today,
        calendar,
        holidayNames: new Map(holidays.map((h) => [h.date.toISOString().slice(0, 10), h.name])),
        rows: rows.map((r) => ({
            date: r.date.toISOString().slice(0, 10), status: r.status,
            checkIn: hhmm(r.checkIn, timeZone), checkOut: hhmm(r.checkOut, timeZone),
            hours: r.workingHours == null ? null : Number(r.workingHours), breakMinutes: r.breakMinutes, lateMinutes: r.lateMinutes, earlyMinutes: r.earlyMinutes,
        })),
        leaves: leaves.map((l) => ({
            start: l.startDate.toISOString().slice(0, 10), end: l.endDate.toISOString().slice(0, 10), days: Number(l.days),
            paid: l.type !== "UNPAID", name: l.leaveType?.name ?? null, // paid from the marker fixed at approval, as payroll reads it
        })),
    })
    return { ...out, today }
}

/** Hours between check-in and check-out less breaks, to 2 decimals (never negative) */
export function workedHours(checkIn: Date, checkOut: Date, breakMinutes: number): number {
    return Math.max(0, Math.round(((checkOut.getTime() - checkIn.getTime()) / 60_000 - breakMinutes) / 60 * 100) / 100)
}

/** Minutes of a running break up to now */
export const runningBreak = (startedAt: Date | null, now: Date) => (startedAt ? Math.max(0, Math.round((now.getTime() - startedAt.getTime()) / 60_000)) : 0)

/**
 * `employeeAttendance` for many employees at once (attendance register, Phase 4): one read of attendance,
 * leaves, the work calendar and holidays, then the same day rules (`attendancePeriod`) for each person.
 */
export async function teamAttendance(tenantId: string, employeeIds: string[], from: string, to: string): Promise<{ byEmployee: Map<string, { days: AttendanceDay[]; summary: AttendanceSummary }>; today: string }> {
    const [{ today, timeZone }, rows, leaves, calendar, holidays] = await Promise.all([
        businessToday(tenantId),
        prisma.attendance.findMany({ where: { tenantId, employeeId: { in: employeeIds }, date: { gte: dayDate(from), lte: dayDate(to) } } }),
        prisma.leave.findMany({
            where: { tenantId, employeeId: { in: employeeIds }, status: "APPROVED", startDate: { lte: dayDate(to) }, endDate: { gte: dayDate(from) } },
            select: { employeeId: true, startDate: true, endDate: true, days: true, type: true, leaveType: { select: { name: true, isPaid: true } } },
        }),
        workCalendar(tenantId, dayDate(from), dayDate(to)),
        prisma.holiday.findMany({ where: { tenantId, isOptional: false, date: { gte: dayDate(from), lte: dayDate(to) } }, select: { date: true, name: true } }),
    ])
    const holidayNames = new Map(holidays.map((h) => [h.date.toISOString().slice(0, 10), h.name]))
    const byEmployee = new Map<string, { days: AttendanceDay[]; summary: AttendanceSummary }>()
    for (const id of employeeIds) {
        byEmployee.set(id, attendancePeriod(from, to, {
            today,
            calendar,
            holidayNames,
            rows: rows.filter((r) => r.employeeId === id).map((r) => ({
                date: r.date.toISOString().slice(0, 10), status: r.status,
                checkIn: hhmm(r.checkIn, timeZone), checkOut: hhmm(r.checkOut, timeZone),
                hours: r.workingHours == null ? null : Number(r.workingHours), breakMinutes: r.breakMinutes, lateMinutes: r.lateMinutes, earlyMinutes: r.earlyMinutes,
            })),
            leaves: leaves.filter((l) => l.employeeId === id).map((l) => ({
                start: l.startDate.toISOString().slice(0, 10), end: l.endDate.toISOString().slice(0, 10), days: Number(l.days),
                paid: l.type !== "UNPAID", name: l.leaveType?.name ?? null, // paid from the marker fixed at approval, as payroll reads it
            })),
        }))
    }
    return { byEmployee, today }
}
