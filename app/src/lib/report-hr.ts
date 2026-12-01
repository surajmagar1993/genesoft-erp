import { prisma } from "@/lib/prisma"
import { leaveBalancesFor } from "@/lib/leave-types"
import { teamAttendance } from "@/lib/attendance"
import { tenantTimeZone } from "@/lib/timezone"
import { ymdOf } from "@/lib/ageing"
import type { DayKind } from "@/lib/attendance-days"

/**
 * HR reports (Phase 4 Step 5; Full HR access, no salaries). Employment on a day: joined on or before it and
 * not yet gone (last working day on or after it). Someone marked Resigned or Terminated without a last
 * working day (recorded before it was asked for) is counted as gone and reported as "date not recorded".
 */
const LEFT = ["RESIGNED", "TERMINATED"] as const
type Emp = { id: string; displayName: string; employeeNumber: string; status: string; joiningDate: Date; exitDate: Date | null; department: { name: string } | null; designation: { title: string } | null }

async function employees(tenantId: string): Promise<Emp[]> {
    return prisma.employee.findMany({
        where: { tenantId },
        select: { id: true, displayName: true, employeeNumber: true, status: true, joiningDate: true, exitDate: true, department: { select: { name: true } }, designation: { select: { title: true } } },
        orderBy: { displayName: "asc" },
    }) as Promise<Emp[]>
}

const left = (e: Emp) => (LEFT as readonly string[]).includes(e.status)
/** Employed on the day (both ends counted); null = can't tell (left, date not recorded) */
function employedOn(e: Emp, day: string): boolean | null {
    if (ymdOf(e.joiningDate) > day) return false
    if (e.exitDate) return ymdOf(e.exitDate) >= day
    return left(e) ? null : true
}

export interface CountRow { name: string; count: number }

/** Headcount on a day, by department and by designation */
export async function headcount(tenantId: string, day: string): Promise<{ total: number; byDepartment: CountRow[]; byDesignation: CountRow[]; unknownExit: number }> {
    const all = await employees(tenantId)
    const on = all.filter((e) => employedOn(e, day) === true)
    const group = (key: (e: Emp) => string) => {
        const m = new Map<string, number>()
        for (const e of on) m.set(key(e), (m.get(key(e)) ?? 0) + 1)
        return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    }
    return {
        total: on.length,
        byDepartment: group((e) => e.department?.name || "No department"),
        byDesignation: group((e) => e.designation?.title || "No designation"),
        unknownExit: all.filter((e) => ymdOf(e.joiningDate) <= day && employedOn(e, day) === null).length,
    }
}

export interface TurnoverRow { month: string; joiners: number; leavers: number; headcountAtEnd: number }

/** Joiners, leavers (by last working day) and month-end headcount for each month of a year */
export async function turnover(tenantId: string, year: number): Promise<{ rows: TurnoverRow[]; unknownExit: number }> {
    const all = await employees(tenantId)
    const rows: TurnoverRow[] = []
    for (let m = 0; m < 12; m++) {
        const first = `${year}-${String(m + 1).padStart(2, "0")}-01`
        const last = new Date(Date.UTC(year, m + 1, 0)).toISOString().slice(0, 10)
        const inMonth = (d: Date | null) => !!d && ymdOf(d) >= first && ymdOf(d) <= last
        rows.push({
            month: first.slice(0, 7),
            joiners: all.filter((e) => inMonth(e.joiningDate)).length,
            leavers: all.filter((e) => inMonth(e.exitDate)).length,
            headcountAtEnd: all.filter((e) => employedOn(e, last) === true).length,
        })
    }
    return { rows, unknownExit: all.filter((e) => left(e) && !e.exitDate).length }
}

export interface LeaveBalanceRow { employee: string; number: string; leaveType: string; total: number | null; used: number; pending: number; available: number | null }

/** Every current employee × active leave type for the leave year (same rules as Leave balances) */
export async function leaveBalanceReport(tenantId: string, today: string): Promise<{ year: number; startMonth: number; rows: LeaveBalanceRow[] }> {
    const current = (await employees(tenantId)).filter((e) => employedOn(e, today) === true)
    const { year, startMonth, balances } = await leaveBalancesFor(tenantId, current.map((e) => e.id))
    const rows: LeaveBalanceRow[] = []
    for (const e of current) {
        for (const b of balances.get(e.id) ?? []) {
            rows.push({ employee: e.displayName, number: e.employeeNumber, leaveType: b.name, total: b.total, used: b.used, pending: b.pending, available: b.available })
        }
    }
    return { year, startMonth, rows }
}

const MARK: Record<DayKind, string> = { PRESENT: "P", LATE: "P*", HALF_DAY: "½", LEAVE: "L", ABSENT: "A", WEEKEND: "W", HOLIDAY: "H", NOT_MARKED: "–", UPCOMING: "" }
export const ATTENDANCE_MARKS = "P present (P* late) · ½ half day · L leave · A absent · W weekend · H holiday · – not marked"

export interface RegisterRow { employee: string; number: string; marks: Record<string, string>; present: number; paidLeave: number; unpaidLeave: number; absent: number; payable: number }

/** Attendance register (muster roll) for a month: everyone employed at some point in it, one mark per day */
export async function attendanceRegister(tenantId: string, month: string): Promise<{ days: string[]; rows: RegisterRow[] }> {
    const [y, m] = month.split("-").map(Number)
    const from = `${month}-01`
    const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    const all = await employees(tenantId)
    const staff = all.filter((e) => ymdOf(e.joiningDate) <= to && (e.exitDate ? ymdOf(e.exitDate) >= from : !left(e)))
    // Totals over each person's own employment days (joined or left mid-month), as payroll counts them:
    // one read per distinct span (usually just the whole month)
    const spanOf = (e: Emp) => ({ start: ymdOf(e.joiningDate) > from ? ymdOf(e.joiningDate) : from, end: e.exitDate && ymdOf(e.exitDate) < to ? ymdOf(e.exitDate) : to })
    const spans = new Map<string, string[]>()
    for (const e of staff) { const s = spanOf(e); const k = `${s.start}|${s.end}`; spans.set(k, [...(spans.get(k) ?? []), e.id]) }
    const byEmployee = new Map<string, { days: { date: string; kind: DayKind }[]; summary: { present: number; paidLeave: number; unpaidLeave: number; absent: number; payable: number } }>()
    for (const [k, ids] of spans) {
        const [start, end] = k.split("|")
        const part = await teamAttendance(tenantId, ids, start, end)
        for (const [id, v] of part.byEmployee) byEmployee.set(id, v)
    }
    const days: string[] = []
    for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d = new Date(d.getTime() + 86_400_000)) days.push(d.toISOString().slice(0, 10))
    const rows = staff.map((e) => {
        const a = byEmployee.get(e.id)!
        const marks: Record<string, string> = {}
        for (const d of a.days) marks[d.date] = MARK[d.kind] // days outside employment aren't in the span: left blank
        return { employee: e.displayName, number: e.employeeNumber, marks, present: a.summary.present, paidLeave: a.summary.paidLeave, unpaidLeave: a.summary.unpaidLeave, absent: a.summary.absent, payable: a.summary.payable }
    })
    return { days, rows }
}

export interface LateRow { date: string; employee: string; number: string; checkIn: string; lateMinutes: number }

/** Late check-ins (minutes late against the shift) in a period, newest first */
export async function lateCheckIns(tenantId: string, from: string, to: string): Promise<LateRow[]> {
    const [timeZone, rows] = await Promise.all([
        tenantTimeZone(tenantId),
        prisma.attendance.findMany({
            where: { tenantId, lateMinutes: { gt: 0 }, date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
            select: { date: true, checkIn: true, lateMinutes: true, employee: { select: { displayName: true, employeeNumber: true } } },
            orderBy: [{ date: "desc" }, { lateMinutes: "desc" }],
        }),
    ])
    const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" })
    return rows.map((r) => ({ date: ymdOf(r.date), employee: r.employee.displayName, number: r.employee.employeeNumber, checkIn: r.checkIn ? time.format(r.checkIn) : "", lateMinutes: r.lateMinutes ?? 0 }))
}

