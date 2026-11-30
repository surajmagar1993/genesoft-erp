"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId, getTenantRole } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { assertCanActForEmployee } from "@/lib/employee-access"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { isUuid } from "@/lib/utils"
import { zonedDateTime } from "@/lib/timezone"
import { parseLeaveDate } from "@/lib/leave-days"
import { workCalendar } from "@/lib/leave-types"
import { dayDate, weekStart, type AttendanceDay, type AttendanceSummary } from "@/lib/attendance-days"
import { businessToday, employeeAttendance, runningBreak, workedHours } from "@/lib/attendance"
import { shiftFor } from "@/lib/shifts"
import { shiftMarks } from "@/lib/shift-rules"

const MODULE = "hr" as const
const DAY = 86_400_000
const plusDays = (day: string, n: number) => new Date(dayDate(day).getTime() + n * DAY).toISOString().slice(0, 10)

export interface AttendanceWeek { from: string; to: string; today: string; days: AttendanceDay[]; summary: AttendanceSummary; shift: { name: string; startTime: string; endTime: string } | null }

async function week(tenantId: string, employeeId: string, start?: string): Promise<AttendanceWeek> {
    const { today } = await businessToday(tenantId)
    const from = weekStart(start && parseLeaveDate(start) ? start : today)
    const to = plusDays(from, 6)
    // The shift of the week on screen (its last day, or today for the current week)
    const [{ days, summary }, shift] = await Promise.all([employeeAttendance(tenantId, employeeId, from, to), shiftFor(tenantId, employeeId, to < today ? to : today)])
    return { from, to, today, days, summary, shift: shift ? { name: shift.name, startTime: shift.startTime, endTime: shift.endTime } : null }
}

/** Employee Portal: one week of the employee's own attendance (managers: anyone's) */
export async function getMyAttendanceWeek(employeeId: string, start?: string): Promise<AttendanceWeek> {
    const tenantId = await getTenantId()
    await assertCanActForEmployee(tenantId, employeeId)
    return week(tenantId, employeeId, start)
}

/** HR → Attendance → a person: their week */
export async function getEmployeeAttendanceWeek(employeeId: string, start?: string): Promise<{ employee: { id: string; name: string; number: string }; week: AttendanceWeek } | null> {
    const tenantId = await getTenantId(MODULE)
    const emp = isUuid(employeeId) ? await prisma.employee.findFirst({ where: { id: employeeId, tenantId }, select: { id: true, displayName: true, employeeNumber: true } }) : null
    if (!emp) return null
    return { employee: { id: emp.id, name: emp.displayName, number: emp.employeeNumber }, week: await week(tenantId, emp.id, start) }
}

export type TodayState = "IN" | "ON_BREAK" | "DONE" | "ON_LEAVE" | "ABSENT" | "NOT_IN"

/** HR → Attendance: who is in, on leave or not in yet today, and corrections waiting */
export async function getAttendanceToday() {
    const tenantId = await getTenantId(MODULE)
    const { today, timeZone } = await businessToday(tenantId)
    const date = dayDate(today)
    const [employees, rows, leaves, calendar, corrections] = await Promise.all([
        prisma.employee.findMany({ where: { tenantId, status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] } }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true, employeeNumber: true, department: { select: { name: true } } } }),
        prisma.attendance.findMany({ where: { tenantId, date } }),
        prisma.leave.findMany({ where: { tenantId, status: "APPROVED", startDate: { lte: date }, endDate: { gte: date } }, select: { employeeId: true, days: true, leaveType: { select: { name: true } } } }),
        workCalendar(tenantId, date, date),
        prisma.attendanceCorrection.findMany({ where: { tenantId, status: "PENDING" }, orderBy: { date: "desc" }, take: 100, include: { employee: { select: { displayName: true } } } }),
    ])
    const time = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d) : null)
    const workingDay = !calendar.weekend.includes(date.getUTCDay()) && !calendar.holidays.has(today)
    const people = employees.map((e) => {
        const r = rows.find((x) => x.employeeId === e.id)
        const lv = leaves.find((l) => l.employeeId === e.id)
        const state: TodayState = r?.checkIn && !r.checkOut ? (r.breakStartedAt ? "ON_BREAK" : "IN") : r?.checkOut ? "DONE" : lv ? "ON_LEAVE" : r?.status === "ABSENT" ? "ABSENT" : "NOT_IN"
        return { id: e.id, name: e.displayName, number: e.employeeNumber, department: e.department?.name ?? null, state, checkIn: time(r?.checkIn ?? null), checkOut: time(r?.checkOut ?? null), leave: lv?.leaveType?.name ?? (lv ? "Leave" : null) }
    })
    return {
        today, workingDay, people,
        corrections: corrections.map((c) => ({ id: c.id, employeeId: c.employeeId, employeeName: c.employee.displayName, date: c.date.toISOString().slice(0, 10), checkIn: time(c.checkIn), checkOut: time(c.checkOut), reason: c.reason, createdAt: c.createdAt.toISOString() })),
    }
}

/** An employee asks to fix a day's times (missed or wrong check-in / check-out); times are the business's local time */
async function _requestAttendanceCorrection(input: { employeeId: string; date: string; checkIn?: string; checkOut?: string; reason: string }) {
    const tenantId = await getTenantId()
    await assertCanActForEmployee(tenantId, input.employeeId)
    const day = parseLeaveDate(input.date ?? "")
    if (!day) throw new Error("Choose the day to correct")
    const { today, timeZone } = await businessToday(tenantId)
    if (input.date > today) throw new Error("Corrections are for days that have passed")
    if (dayDate(today).getTime() - day.getTime() > 60 * DAY) throw new Error("Ask for a correction within 60 days")
    const t = (v?: string) => (v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? zonedDateTime(input.date, v, timeZone) : null)
    const checkIn = t(input.checkIn)
    const checkOut = t(input.checkOut)
    if ((input.checkIn && !checkIn) || (input.checkOut && !checkOut)) throw new Error("Enter times as hours and minutes")
    if (!checkIn && !checkOut) throw new Error("Give the check-in time, the check-out time or both")
    if (checkIn && checkOut && checkOut <= checkIn) throw new Error("Check-out must be after check-in")
    const reason = input.reason?.trim() ?? ""
    if (!reason || reason.length > 200) throw new Error("Say what happened (up to 200 characters)")
    // One waiting correction per person and day, even from two tabs (lock on the pair)
    const c = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${input.employeeId}:${input.date}`}))`
        if (await tx.attendanceCorrection.findFirst({ where: { tenantId, employeeId: input.employeeId, date: day, status: "PENDING" } })) throw new Error(`There's already a correction waiting for ${input.date}`)
        return tx.attendanceCorrection.create({ data: { tenantId, employeeId: input.employeeId, date: day, checkIn, checkOut, reason } })
    })
    revalidatePath("/hr/attendance")
    revalidatePath("/hr/portal")
    return { id: c.id }
}

/** Approving writes the times into that day's attendance (breaks already recorded are kept) */
async function _decideAttendanceCorrection(id: string, approve: boolean) {
    const tenantId = await getTenantManagerId(MODULE)
    const c = isUuid(id) ? await prisma.attendanceCorrection.findFirst({ where: { id, tenantId }, include: { employee: { select: { userId: true, displayName: true } } } }) : null
    if (!c) throw new Error("Correction not found")
    if (c.status !== "PENDING") throw new Error("This correction has already been decided")
    const user = await getCurrentUser()
    if (user && c.employee.userId === user.id && !["ADMIN", "SUPER_ADMIN"].includes(await getTenantRole())) throw new Error("Ask another manager or an admin to decide on your own correction")
    const [{ timeZone }, shift] = await Promise.all([businessToday(tenantId), approve ? shiftFor(tenantId, c.employeeId, c.date.toISOString().slice(0, 10)) : null])
    await prisma.$transaction(async (tx) => {
        const { count } = await tx.attendanceCorrection.updateMany({ where: { id: c.id, tenantId, status: "PENDING" }, data: { status: approve ? "APPROVED" : "REJECTED", decidedById: user?.id ?? null, decidedAt: new Date() } })
        if (!count) throw new Error("This correction has already been decided")
        if (!approve) return
        const key = { tenantId_employeeId_date: { tenantId, employeeId: c.employeeId, date: c.date } }
        const row = await tx.attendance.findUnique({ where: key })
        const checkIn = c.checkIn ?? row?.checkIn ?? null
        const checkOut = c.checkOut ?? row?.checkOut ?? null
        if (checkIn && checkOut && checkOut <= checkIn) throw new Error("With this correction check-out would come before check-in")
        // A running break: kept while the day is still open, counted when it now has a check-out
        const running = checkOut && row?.breakStartedAt ? runningBreak(row.breakStartedAt, new Date()) : 0
        const breakMinutes = (row?.breakMinutes ?? 0) + running
        const hours = checkIn && checkOut ? workedHours(checkIn, checkOut, breakMinutes) : null
        // Late / early / half day against the employee's shift for that day (none: present, no marks)
        const day = c.date.toISOString().slice(0, 10)
        const marks = shiftMarks(shift, day, timeZone, { checkIn, checkOut, hours })
        const status = marks.status
        await tx.attendance.upsert({
            where: key,
            create: { tenantId, employeeId: c.employeeId, date: c.date, checkIn, checkOut, workingHours: hours, status, shiftId: shift?.id ?? null, lateMinutes: marks.lateMinutes, earlyMinutes: marks.earlyMinutes, notes: `Corrected: ${c.reason}`.slice(0, 500) },
            update: { checkIn, checkOut, workingHours: hours, status, breakMinutes, shiftId: shift?.id ?? null, lateMinutes: marks.lateMinutes, earlyMinutes: marks.earlyMinutes, ...(checkOut ? { breakStartedAt: null } : {}) },
        })
    })
    await logTenantAudit(tenantId, approve ? "ATTENDANCE_CORRECTION_APPROVED" : "ATTENDANCE_CORRECTION_REJECTED", { target: { type: "employee", id: c.employeeId }, metadata: { employee: c.employee.displayName, date: c.date.toISOString().slice(0, 10) } })
    revalidatePath("/hr/attendance")
    return { status: approve ? "APPROVED" : "REJECTED" }
}

export async function requestAttendanceCorrection(...args: Parameters<typeof _requestAttendanceCorrection>) {
    return safeAction(() => _requestAttendanceCorrection(...args))
}
export async function decideAttendanceCorrection(...args: Parameters<typeof _decideAttendanceCorrection>) {
    return safeAction(() => _decideAttendanceCorrection(...args))
}
