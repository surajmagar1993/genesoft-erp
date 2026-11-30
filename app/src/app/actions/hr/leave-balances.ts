"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { assertPlanFeature } from "@/lib/plan-limits"
import { patchTenantSettings } from "@/lib/tenant-settings-lock"
import { isUuid } from "@/lib/utils"
import { tenantTimeZone } from "@/lib/timezone"
import { leaveYearOf } from "@/lib/leave-days"
import { hasLeavePolicies, leaveBalancesFor, leaveYearStartMonth, type LeaveBalance } from "@/lib/leave-types"

const MODULE = "hr" as const
/** People whose balances are shown (those who have left are not) */
const CURRENT = ["ACTIVE", "ON_LEAVE", "PROBATION"] as const

export type LeaveYearMode = "CALENDAR" | "FINANCIAL"

/** HR Settings → Leave year: calendar year or the business's financial year */
export async function getLeaveYearSetting(): Promise<{ mode: LeaveYearMode; fiscalYearStart: number; policies: boolean }> {
    const tenantId = await getTenantId(MODULE)
    const [t, policies] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true, fiscalYearStart: true } }),
        hasLeavePolicies(tenantId),
    ])
    const mode = (t?.settings as { hr?: { leaveYear?: string } } | null)?.hr?.leaveYear === "FINANCIAL" ? "FINANCIAL" : "CALENDAR"
    return { mode, fiscalYearStart: t?.fiscalYearStart ?? 1, policies }
}

async function _saveLeaveYearSetting(mode: LeaveYearMode) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "leave")
    if (mode !== "CALENDAR" && mode !== "FINANCIAL") throw new Error("Choose calendar year or financial year")
    const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { fiscalYearStart: true } })
    // Adjustments are saved against a leave year: moving the year's start would silently move them into other periods
    if ((t?.fiscalYearStart ?? 1) !== 1 && (await prisma.leaveAdjustment.count({ where: { tenantId } }))) {
        throw new Error("Balance adjustments have already been made for the current leave year setting, so it can't be changed")
    }
    let changed = false
    await patchTenantSettings(tenantId, (s) => {
        const hr = (s.hr ?? {}) as Record<string, unknown>
        if ((hr.leaveYear === "FINANCIAL" ? "FINANCIAL" : "CALENDAR") === mode) return s
        changed = true
        return { ...s, hr: { ...hr, leaveYear: mode } }
    })
    if (changed) await logTenantAudit(tenantId, "LEAVE_YEAR_CHANGED", { metadata: { mode } })
    revalidatePath("/hr/settings")
    return { mode }
}

export interface TeamBalanceRow {
    employeeId: string
    name: string
    number: string
    department: string | null
    balances: LeaveBalance[]
}

/** HR → Leave balances: everyone's balance per leave type in a leave year */
export async function getTeamLeaveBalances(year?: number): Promise<{ year: number; startMonth: number; currentYear: number; policies: boolean; rows: TeamBalanceRow[] }> {
    const tenantId = await getTenantId(MODULE)
    const [employees, policies, startMonth] = await Promise.all([
        prisma.employee.findMany({
            where: { tenantId, status: { in: [...CURRENT] } },
            orderBy: { displayName: "asc" },
            select: { id: true, displayName: true, employeeNumber: true, department: { select: { name: true } } },
        }),
        hasLeavePolicies(tenantId),
        leaveYearStartMonth(tenantId),
    ])
    const currentYear = leaveYearOf(new Date(), startMonth)
    const wanted = year && Number.isInteger(year) && year >= 2000 && year <= currentYear + 1 ? year : currentYear
    const { balances } = await leaveBalancesFor(tenantId, employees.map((e) => e.id), { year: wanted, policies, startMonth })
    return {
        year: wanted, startMonth, currentYear, policies,
        rows: employees.map((e) => ({ employeeId: e.id, name: e.displayName, number: e.employeeNumber, department: e.department?.name ?? null, balances: balances.get(e.id) ?? [] })),
    }
}

export interface AdjustmentRow { id: string; leaveTypeName: string; days: number; kind: string; reason: string; createdAt: string }

/** One employee's balances and the adjustments made by hand, for a leave year */
export async function getEmployeeLeaveDetail(employeeId: string, year?: number) {
    const tenantId = await getTenantId(MODULE)
    if (!isUuid(employeeId)) return null
    const emp = await prisma.employee.findFirst({ where: { id: employeeId, tenantId }, select: { id: true, displayName: true, employeeNumber: true } })
    if (!emp) return null
    const [policies, startMonth] = await Promise.all([hasLeavePolicies(tenantId), leaveYearStartMonth(tenantId)])
    const currentYear = leaveYearOf(new Date(), startMonth)
    const wanted = year && Number.isInteger(year) && year >= 2000 && year <= currentYear + 1 ? year : currentYear
    const [{ balances }, adjustments, types, zone] = await Promise.all([
        leaveBalancesFor(tenantId, [emp.id], { year: wanted, policies, startMonth }),
        prisma.leaveAdjustment.findMany({ where: { tenantId, employeeId: emp.id, leaveYear: wanted }, orderBy: { createdAt: "desc" }, include: { leaveType: { select: { name: true } } } }),
        prisma.leavePolicy.findMany({ where: { tenantId, isActive: true, isPaid: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
        tenantTimeZone(tenantId),
    ])
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" })
    return {
        employee: { id: emp.id, name: emp.displayName, number: emp.employeeNumber },
        year: wanted, startMonth, currentYear, policies,
        /** Adjustments are accepted for the last ten leave years and the next one */
        adjustable: wanted >= currentYear - 10 && wanted <= currentYear + 1,
        balances: balances.get(emp.id) ?? [],
        paidTypes: types,
        adjustments: adjustments.map((a): AdjustmentRow => ({ id: a.id, leaveTypeName: a.leaveType.name, days: Number(a.days), kind: a.kind, reason: a.reason, createdAt: day.format(a.createdAt) })),
    }
}

export interface LeaveAdjustmentInput {
    employeeId: string
    leaveTypeId: string
    year: number
    days: number
    kind: "OPENING" | "GRANT" | "CORRECTION"
    reason: string
}

async function _addLeaveAdjustment(input: LeaveAdjustmentInput) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "leave")
    const days = Number(input.days)
    if (!Number.isFinite(days) || days === 0 || Math.abs(days) > 366 || Math.round(days * 2) !== days * 2) throw new Error("Enter the days to add (or, with a minus, to take off) in whole or half days")
    if (!["OPENING", "GRANT", "CORRECTION"].includes(input.kind)) throw new Error("Choose what kind of adjustment this is")
    const reason = input.reason?.trim() ?? ""
    if (!reason || reason.length > 200) throw new Error("Give a reason (up to 200 characters)")
    const startMonth = await leaveYearStartMonth(tenantId)
    const current = leaveYearOf(new Date(), startMonth)
    if (!Number.isInteger(input.year) || input.year < current - 10 || input.year > current + 1) throw new Error("Choose a leave year from the last ten years or the next one")
    const [emp, type] = await Promise.all([
        isUuid(input.employeeId) ? prisma.employee.findFirst({ where: { id: input.employeeId, tenantId }, select: { id: true, displayName: true } }) : null,
        isUuid(input.leaveTypeId) ? prisma.leavePolicy.findFirst({ where: { id: input.leaveTypeId, tenantId }, select: { id: true, name: true, isPaid: true } }) : null,
    ])
    if (!emp) throw new Error("Employee not found")
    if (!type) throw new Error("Leave type not found")
    if (!type.isPaid) throw new Error(`${type.name} is unpaid, so it has no balance to adjust`)
    const user = await getCurrentUser()
    const adj = await prisma.leaveAdjustment.create({
        data: { tenantId, employeeId: emp.id, leaveTypeId: type.id, leaveYear: input.year, days, kind: input.kind, reason, createdById: user?.id ?? null },
    })
    await logTenantAudit(tenantId, "LEAVE_BALANCE_ADJUSTED", { target: { type: "employee", id: emp.id }, metadata: { employee: emp.displayName, leaveType: type.name, year: input.year, days, kind: input.kind } })
    revalidatePath("/hr/leave-balances")
    return { id: adj.id }
}

/** Removes an adjustment made by mistake (logged) */
async function _deleteLeaveAdjustment(id: string) {
    const tenantId = await getTenantManagerId(MODULE)
    const adj = isUuid(id) ? await prisma.leaveAdjustment.findFirst({ where: { id, tenantId }, include: { employee: { select: { displayName: true } }, leaveType: { select: { name: true } } } }) : null
    if (!adj) throw new Error("Adjustment not found")
    await prisma.leaveAdjustment.deleteMany({ where: { id: adj.id, tenantId } })
    await logTenantAudit(tenantId, "LEAVE_ADJUSTMENT_DELETED", { target: { type: "employee", id: adj.employeeId }, metadata: { employee: adj.employee.displayName, leaveType: adj.leaveType.name, year: adj.leaveYear, days: Number(adj.days) } })
    revalidatePath("/hr/leave-balances")
    return { deleted: true }
}

export async function saveLeaveYearSetting(...args: Parameters<typeof _saveLeaveYearSetting>) {
    return safeAction(() => _saveLeaveYearSetting(...args))
}
export async function addLeaveAdjustment(...args: Parameters<typeof _addLeaveAdjustment>) {
    return safeAction(() => _addLeaveAdjustment(...args))
}
export async function deleteLeaveAdjustment(...args: Parameters<typeof _deleteLeaveAdjustment>) {
    return safeAction(() => _deleteLeaveAdjustment(...args))
}
