import { AU_FDV_LEAVE_CODE, auLeaveShare, isAuFdvLeave } from "@/lib/australia-payroll"
import type { LeavePolicy } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { countLeaveDays, leaveBalance, leaveYearOf, leaveYearRange, legacyTypeFor, parseLeaveDate, type WorkCalendar } from "@/lib/leave-days"
import { fireLeaveRequested } from "@/lib/employee-access"
import { getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"

/** A business's leave type as screens use it */
export interface LeaveTypeRow {
    id: string
    name: string
    code: string
    color: string | null
    isPaid: boolean
    yearlyDays: number
    accrual: "YEARLY" | "MONTHLY"
    carryForwardDays: number
    allowHalfDay: boolean
    documentAfterDays: number | null
    isActive: boolean
    sortOrder: number
    /** Leave requests that use it (it can only be deleted when 0) */
    used: number
}

export const toLeaveTypeRow = (t: LeavePolicy, used = 0): LeaveTypeRow => ({
    id: t.id,
    name: t.name,
    code: t.code,
    color: t.color,
    isPaid: t.isPaid,
    yearlyDays: Number(t.yearlyDays),
    accrual: t.accrual,
    carryForwardDays: Number(t.carryForwardDays),
    allowHalfDay: t.allowHalfDay,
    documentAfterDays: t.documentAfterDays,
    isActive: t.isActive,
    sortOrder: t.sortOrder,
    used,
})

/**
 * Starter leave types a business may add with one click (names only: allowances are the business's
 * own decision, so they start at 0 and are filled in on the leave type page). Australia starts at the
 * National Employment Standards minimums, built up each month and kept from year to year.
 */
export function suggestedLeaveTypes(countryCode: string | null | undefined): { name: string; code: string; isPaid: boolean; yearlyDays?: number; accrual?: "MONTHLY"; carryForwardDays?: number }[] {
    const unpaid = { name: "Unpaid leave", code: "LOP", isPaid: false }
    if (countryCode === "AU") {
        // NES: unused annual and personal leave carries over (366, the most the leave type form takes, i.e. no practical limit)
        return [
            { name: "Annual leave", code: "AL", isPaid: true, yearlyDays: 20, accrual: "MONTHLY", carryForwardDays: 366 },
            { name: "Personal/carer's leave", code: "PCL", isPaid: true, yearlyDays: 10, accrual: "MONTHLY", carryForwardDays: 366 },
            // All 10 days from the start of each year, for everyone (casuals too), not carried over
            { name: "Family and domestic violence leave", code: AU_FDV_LEAVE_CODE, isPaid: true, yearlyDays: 10 },
            unpaid,
        ]
    }
    if (countryCode === "IN") {
        return [{ name: "Casual leave", code: "CL", isPaid: true }, { name: "Sick leave", code: "SL", isPaid: true }, { name: "Earned leave", code: "EL", isPaid: true }, { ...unpaid, name: "Loss of pay" }]
    }
    return [{ name: "Annual leave", code: "AL", isPaid: true }, { name: "Sick leave", code: "SL", isPaid: true }, unpaid]
}

/** Whether the plan includes leave policies (allowances, balances): Admin → Pricing → HR: leave policies & holidays */
export async function hasLeavePolicies(tenantId: string): Promise<boolean> {
    const [plan, config] = await Promise.all([getEffectivePlan(tenantId), getPlanConfig()])
    return planAllows(config, plan.tier, "leave")
}


/** Creates a pending leave request (HR screen and employee portal share it); the caller checks who may act for the employee */
export async function createLeaveRequest(
    tenantId: string,
    input: { employeeId: string; leaveTypeId: string; startDate: string; endDate: string; reason: string; halfDay?: boolean }
) {
    if (!input.employeeId) throw new Error("Employee is required")
    const start = parseLeaveDate(input.startDate ?? "")
    const end = parseLeaveDate(input.endDate ?? "")
    if (!start || !end) throw new Error("Choose valid start and end dates")
    if (end < start) throw new Error("End date cannot be before start date")
    const reason = input.reason?.trim()
    if (!reason) throw new Error("Reason for leave is required")

    const type = input.leaveTypeId
        ? await prisma.leavePolicy.findFirst({ where: { id: input.leaveTypeId, tenantId, isActive: true } })
        : null
    if (!type) throw new Error("Choose a leave type")
    if (input.halfDay && !type.allowHalfDay) throw new Error(`${type.name} can't be taken as a half day`)

    const days = countLeaveDays(start, end, !!input.halfDay, await workCalendar(tenantId, start, end))
    if (days <= 0) throw new Error(input.halfDay ? "A half day must be a single working day" : "Those dates are all weekends or holidays")

    // Not more than is left of a paid allowance (pending requests count), in the leave year the leave starts in
    if (type.isPaid && (await hasLeavePolicies(tenantId))) {
        const startMonth = await leaveYearStartMonth(tenantId)
        const { balances } = await leaveBalancesFor(tenantId, [input.employeeId], { year: leaveYearOf(start, startMonth), policies: true, startMonth })
        const balance = balances.get(input.employeeId)?.find((b) => b.leaveTypeId === type.id)
        if (balance?.available != null && days > balance.available) {
            throw new Error(`Only ${balance.available} day${balance.available === 1 ? "" : "s"} of ${type.name} left${balance.pending ? ` (${balance.pending} waiting for approval)` : ""}`)
        }
    }

    // No overlapping requests for the same person
    const overlapping = await prisma.leave.findFirst({
        where: { tenantId, employeeId: input.employeeId, status: { in: ["PENDING", "APPROVED"] }, startDate: { lte: end }, endDate: { gte: start } },
        select: { startDate: true, endDate: true },
    })
    if (overlapping) {
        throw new Error(`There's already a leave request from ${overlapping.startDate.toISOString().slice(0, 10)} to ${overlapping.endDate.toISOString().slice(0, 10)}`)
    }

    const leave = await prisma.leave.create({
        data: { tenantId, employeeId: input.employeeId, leaveTypeId: type.id, type: legacyTypeFor(type), startDate: start, endDate: end, days, reason, status: "PENDING" },
    })
    // Workflow rules compare leaveType with the old codes (SICK, CASUAL…); the business's own name comes alongside
    await fireLeaveRequested(tenantId, leave.id, input.employeeId, leave.type, days, type.name)
    return leave
}

export interface LeaveBalance {
    leaveTypeId: string
    name: string
    code: string
    isPaid: boolean
    /** Carried + given + adjusted this leave year (null for types without an allowance, e.g. unpaid leave) */
    total: number | null
    carried: number
    given: number
    adjusted: number
    used: number
    pending: number
    /** null when there is no allowance to count down from */
    available: number | null
}

/** The business's weekend days (HR Settings → Work week); none set = every day is a working day */
export function weekendDays(settings: unknown): number[] {
    const w = (settings as { hr?: { weekend?: unknown } } | null)?.hr?.weekend
    return Array.isArray(w) ? [...new Set(w.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : []
}

/**
 * Weekend days and holidays (not optional ones) between two dates, when the plan includes leave policies
 * & holidays; otherwise an empty calendar, so every day counts as before.
 */
export async function workCalendar(tenantId: string, from: Date, to: Date): Promise<WorkCalendar> {
    if (!(await hasLeavePolicies(tenantId))) return { weekend: [], holidays: new Set() }
    const [t, holidays] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } }),
        prisma.holiday.findMany({ where: { tenantId, isOptional: false, date: { gte: from, lte: to } }, select: { date: true } }),
    ])
    return { weekend: weekendDays(t?.settings), holidays: new Set(holidays.map((h) => h.date.toISOString().slice(0, 10))) }
}

/** The leave type approved comp-off goes to (HR Settings → Work week): must still exist, be paid and active */
export async function compOffLeaveType(tenantId: string) {
    const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } })
    const id = (t?.settings as { hr?: { compOffLeaveTypeId?: string } } | null)?.hr?.compOffLeaveTypeId
    return id && /^[0-9a-f-]{36}$/i.test(id) ? prisma.leavePolicy.findFirst({ where: { id, tenantId, isPaid: true, isActive: true } }) : null
}

/** Month the leave year starts in: January, or the business's financial year (HR Settings → Leave year) */
export async function leaveYearStartMonth(tenantId: string): Promise<number> {
    const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true, fiscalYearStart: true } })
    const hr = (t?.settings as { hr?: { leaveYear?: string } } | null)?.hr
    return hr?.leaveYear === "FINANCIAL" ? Math.min(12, Math.max(1, t?.fiscalYearStart ?? 1)) : 1
}

/**
 * Each active leave type's balance for the given employees in a leave year (default: the current one):
 * carried from last year, given so far, adjusted by hand, approved, pending. Allowances only when the plan
 * includes leave policies (`policies`, looked up when not given); otherwise days taken only.
 */
export async function leaveBalancesFor(
    tenantId: string,
    employeeIds: string[],
    opts: { year?: number; policies?: boolean; startMonth?: number } = {},
): Promise<{ year: number; startMonth: number; balances: Map<string, LeaveBalance[]> }> {
    const today = new Date()
    const [withAllowances, startMonth] = await Promise.all([opts.policies ?? hasLeavePolicies(tenantId), opts.startMonth ?? leaveYearStartMonth(tenantId)])
    const year = opts.year ?? leaveYearOf(today, startMonth)
    const [types, employees, leaves, adjustments] = await Promise.all([
        prisma.leavePolicy.findMany({ where: { tenantId, isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
        prisma.employee.findMany({ where: { tenantId, id: { in: employeeIds } }, select: { id: true, joiningDate: true, employmentType: true, hoursPerWeek: true } }),
        // Up to the end of this leave year; earlier years feed carry forward
        prisma.leave.findMany({
            where: { tenantId, employeeId: { in: employeeIds }, leaveTypeId: { not: null }, status: { in: ["APPROVED", "PENDING"] }, startDate: { gte: leaveYearRange(year - 10, startMonth).start, lt: leaveYearRange(year, startMonth).end } },
            select: { employeeId: true, leaveTypeId: true, status: true, days: true, startDate: true },
        }),
        withAllowances
            ? prisma.leaveAdjustment.findMany({ where: { tenantId, employeeId: { in: employeeIds }, leaveYear: { gte: year - 10, lte: year } }, select: { employeeId: true, leaveTypeId: true, leaveYear: true, days: true } })
            : Promise.resolve([]),
    ])
    // Australia only: part-time staff accrue by ordinary hours over 38, casuals get no paid leave allowance
    const australia = (await prisma.tenant.findUnique({ where: { id: tenantId }, select: { countryCode: true } }))?.countryCode === "AU"
    const balances = new Map<string, LeaveBalance[]>()
    for (const emp of employees) {
        const share = australia ? auLeaveShare(emp.employmentType, emp.hoursPerWeek === null ? null : Number(emp.hoursPerWeek)) : 1
        balances.set(emp.id, types.map((t) => {
            const taken = leaves.filter((l) => l.employeeId === emp.id && l.leaveTypeId === t.id).map((l) => ({ year: leaveYearOf(l.startDate, startMonth), status: l.status, days: Number(l.days) }))
            const adj = adjustments.filter((x) => x.employeeId === emp.id && x.leaveTypeId === t.id).map((x) => ({ year: x.leaveYear, days: Number(x.days) }))
            // Australia's family and domestic violence leave: the full allowance for everyone, including in the year they join
            const fdv = australia && isAuFdvLeave(t.code)
            const f = leaveBalance({ yearlyDays: Number(t.yearlyDays) * (t.isPaid && !fdv ? share : 1), accrual: t.accrual, carryForwardDays: Number(t.carryForwardDays) }, year, { startMonth, joined: fdv ? null : emp.joiningDate, today, trackedFrom: leaveYearOf(t.createdAt, startMonth), taken, adjustments: adj })
            // A count-down only for paid types that give days (by allowance or by hand)
            const counts = withAllowances && t.isPaid && (Number(t.yearlyDays) > 0 || adj.length > 0 || f.carried > 0)
            const total = counts ? Math.max(0, f.carried + f.given + f.adjusted) : null
            return { leaveTypeId: t.id, name: t.name, code: t.code, isPaid: t.isPaid, total, carried: f.carried, given: f.given, adjusted: f.adjusted, used: f.used, pending: f.pending, available: counts ? Math.max(0, f.available) : null }
        }))
    }
    return { year, startMonth, balances }
}

/** One employee's balances in the current leave year (employee portal, leave requests) */
export async function employeeLeaveBalances(tenantId: string, employeeId: string, year?: number, policies?: boolean): Promise<LeaveBalance[]> {
    return (await leaveBalancesFor(tenantId, [employeeId], { year, policies })).balances.get(employeeId) ?? []
}
