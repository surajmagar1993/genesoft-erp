import type { LeavePolicy } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { allowanceSoFar, countLeaveDays, legacyTypeFor, parseLeaveDate } from "@/lib/leave-days"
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
 * own decision, so they start at 0 and are filled in on the leave type page).
 */
export function suggestedLeaveTypes(countryCode: string | null | undefined): { name: string; code: string; isPaid: boolean }[] {
    const unpaid = { name: "Unpaid leave", code: "LOP", isPaid: false }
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

    const days = countLeaveDays(start, end, !!input.halfDay)
    if (days <= 0) throw new Error("A half day must be a single day")

    // Not more than is left of a paid allowance (pending requests count), in the year the leave starts
    if (type.isPaid && Number(type.yearlyDays) > 0 && (await hasLeavePolicies(tenantId))) {
        const balance = (await employeeLeaveBalances(tenantId, input.employeeId, start.getUTCFullYear(), true)).find((b) => b.leaveTypeId === type.id)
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
    /** Days given this year (null for types without an allowance, e.g. unpaid leave) */
    total: number | null
    used: number
    pending: number
    /** null when there is no allowance to count down from */
    available: number | null
}

/**
 * Each active leave type's days for one employee in a calendar year: allowance so far, approved, pending.
 * Allowances only when the plan includes leave policies (`policies`, looked up when not given).
 * shortcut: calendar year, no carry forward or adjustments yet; Phase 2 Step 2 adds the leave year, carry forward and adjustments.
 */
export async function employeeLeaveBalances(tenantId: string, employeeId: string, year: number, policies?: boolean): Promise<LeaveBalance[]> {
    const withAllowances = policies ?? (await hasLeavePolicies(tenantId))
    const today = new Date()
    const from = new Date(Date.UTC(year, 0, 1))
    const to = new Date(Date.UTC(year + 1, 0, 1))
    const [types, leaves] = await Promise.all([
        prisma.leavePolicy.findMany({ where: { tenantId, isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
        prisma.leave.findMany({
            where: { tenantId, employeeId, status: { in: ["APPROVED", "PENDING"] }, startDate: { gte: from, lt: to } },
            select: { leaveTypeId: true, status: true, days: true },
        }),
    ])
    return types.map((t) => {
        const mine = leaves.filter((l) => l.leaveTypeId === t.id)
        const sum = (s: string) => mine.filter((l) => l.status === s).reduce((a, l) => a + Number(l.days), 0)
        const used = sum("APPROVED")
        const pending = sum("PENDING")
        const total = withAllowances && t.isPaid && Number(t.yearlyDays) > 0 ? allowanceSoFar({ yearlyDays: Number(t.yearlyDays), accrual: t.accrual }, year, today) : null
        return { leaveTypeId: t.id, name: t.name, code: t.code, isPaid: t.isPaid, total, used, pending, available: total === null ? null : Math.max(0, total - used - pending) }
    })
}
