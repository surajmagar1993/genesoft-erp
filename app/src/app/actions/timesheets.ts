"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { assertCanActForEmployee, findOwnEmployeeId } from "@/lib/employee-access"
import { businessToday } from "@/lib/attendance"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { cancelApprovals, gate } from "@/lib/approvals"
import { LOCKED_WEEK, weekKey, weekRange, weekStartOf } from "@/lib/timesheets"
import { isUuid } from "@/lib/utils"

const MODULE = "projects"

export interface TimesheetEntryRow { id: string; date: string; project: string; task: string | null; hours: number; description: string; isBillable: boolean; isBilled: boolean }
export interface TimesheetWeek {
    employees: { id: string; name: string }[]
    employeeId: string | null
    weekStart: string
    timesheetId: string | null
    status: string
    entries: TimesheetEntryRow[]
    approvalOn: boolean
}

/** One person's week: their own by default; anyone with Projects access can look at a colleague's (as on the Projects screen) */
async function _getTimesheetWeek(employeeId?: string, week?: string): Promise<TimesheetWeek> {
    const tenantId = await getTenantId(MODULE)
    const start = weekStartOf(week && /^\d{4}-\d{2}-\d{2}$/.test(week) && !Number.isNaN(Date.parse(week)) ? week : (await businessToday(tenantId)).today)
    const employees = await prisma.employee.findMany({ where: { tenantId }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true } })
    const chosen = employeeId && isUuid(employeeId) && employees.some((e) => e.id === employeeId) ? employeeId : await findOwnEmployeeId(tenantId)
    const [sheet, entries, rules] = await Promise.all([
        chosen ? prisma.timesheet.findFirst({ where: { tenantId, employeeId: chosen, weekStart: start }, select: { id: true, status: true } }) : null,
        chosen ? prisma.projectTimeEntry.findMany({
            where: { tenantId, employeeId: chosen, workDate: weekRange(start) },
            orderBy: [{ workDate: "asc" }, { createdAt: "asc" }],
            select: { id: true, workDate: true, hours: true, description: true, isBillable: true, isBilled: true, project: { select: { name: true } }, task: { select: { title: true } } },
        }) : [],
        prisma.approvalRule.count({ where: { tenantId, docType: "TIMESHEET" } }),
    ])
    return {
        employees: employees.map((e) => ({ id: e.id, name: e.displayName })),
        employeeId: chosen,
        weekStart: weekKey(start),
        timesheetId: sheet?.id ?? null,
        status: sheet?.status ?? "DRAFT",
        entries: entries.map((e) => ({ id: e.id, date: weekKey(e.workDate), project: e.project.name, task: e.task?.title ?? null, hours: Number(e.hours), description: e.description, isBillable: e.isBillable, isBilled: e.isBilled })),
        approvalOn: rules > 0,
    }
}

/**
 * Submit a week (the employee, or HR for anyone, like other self-service): approved at once without a timesheet rule,
 * else it waits on /approvals and its hours can't change. The approval is about the employee, not whoever clicked:
 * they can't approve their own hours and "their manager" means the employee's manager.
 */
async function _submitTimesheet(employeeId: string, week: string): Promise<{ status: string }> {
    const tenantId = await getTenantWriterId(MODULE)
    if (!isUuid(employeeId)) throw new Error("Employee not found")
    await assertCanActForEmployee(tenantId, employeeId)
    const emp = await prisma.employee.findFirstOrThrow({ where: { id: employeeId, tenantId }, select: { userId: true } })
    const subject = emp.userId ?? (await getCurrentUser())?.id ?? null
    const start = weekStartOf(week)
    const status = await prisma.$transaction(async (tx) => {
        const sheet = await tx.timesheet.upsert({ where: { tenantId_employeeId_weekStart: { tenantId, employeeId, weekStart: start } }, create: { tenantId, employeeId, weekStart: start }, update: {}, select: { id: true } })
        await tx.$queryRaw`SELECT id FROM timesheets WHERE id = ${sheet.id}::uuid FOR UPDATE`
        const cur = await tx.timesheet.findUniqueOrThrow({ where: { id: sheet.id }, select: { status: true } })
        if (LOCKED_WEEK.includes(cur.status)) throw new Error(cur.status === "APPROVED" ? "This week is already approved" : "This week is already waiting for approval")
        if (!(await tx.projectTimeEntry.count({ where: { tenantId, employeeId, workDate: weekRange(start) } }))) throw new Error("There is no time logged in this week")
        const next = (await gate(tx, { tenantId, docType: "TIMESHEET", docId: sheet.id, amount: null, submittedBy: subject })) === "OK" ? "APPROVED" : "SUBMITTED"
        await tx.timesheet.update({ where: { id: sheet.id }, data: { status: next, submittedAt: new Date() } })
        return next
    })
    revalidatePath("/projects/timesheets")
    revalidatePath("/approvals")
    return { status }
}

/** Back to draft: withdraw one waiting for approval (the employee, or HR), or reopen an approved one (Projects full) while none of its hours are invoiced */
async function _reopenTimesheet(timesheetId: string): Promise<{ status: string }> {
    const tenantId = await getTenantWriterId(MODULE)
    if (!isUuid(timesheetId)) throw new Error("Timesheet not found")
    const peek = await prisma.timesheet.findFirst({ where: { id: timesheetId, tenantId }, select: { status: true, employeeId: true } })
    if (!peek) throw new Error("Timesheet not found")
    if (peek.status === "APPROVED") await getTenantManagerId(MODULE)
    else await assertCanActForEmployee(tenantId, peek.employeeId)
    const sheet = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM timesheets WHERE id = ${timesheetId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
        const t = await tx.timesheet.findFirstOrThrow({ where: { id: timesheetId, tenantId } })
        if (t.status !== peek.status) throw new Error("This timesheet just changed. Refresh and try again.")
        if (!LOCKED_WEEK.includes(t.status)) throw new Error("This timesheet is already open for changes")
        if (await tx.projectTimeEntry.count({ where: { tenantId, employeeId: t.employeeId, workDate: weekRange(t.weekStart), isBilled: true } })) {
            throw new Error("Some of this week's hours are already invoiced, so it can't be reopened")
        }
        await cancelApprovals(tx, tenantId, "TIMESHEET", t.id, true)
        await tx.timesheet.update({ where: { id: t.id }, data: { status: "DRAFT" } })
        return t
    })
    if (sheet.status === "APPROVED") await logTenantAudit(tenantId, "TIMESHEET_REOPENED", { target: { type: "timesheet", id: sheet.id }, metadata: { employeeId: sheet.employeeId, weekStart: weekKey(sheet.weekStart) } })
    revalidatePath("/projects/timesheets")
    revalidatePath("/approvals")
    return { status: "DRAFT" }
}

/** For links from Approvals and notifications (/projects/timesheets/<id>) */
async function _timesheetWeekOf(timesheetId: string): Promise<{ employeeId: string; week: string } | null> {
    const tenantId = await getTenantId(MODULE)
    if (!isUuid(timesheetId)) return null
    const t = await prisma.timesheet.findFirst({ where: { id: timesheetId, tenantId }, select: { employeeId: true, weekStart: true } })
    return t ? { employeeId: t.employeeId, week: weekKey(t.weekStart) } : null
}

export async function getTimesheetWeek(...a: Parameters<typeof _getTimesheetWeek>) { return safeAction(() => _getTimesheetWeek(...a)) }
export async function submitTimesheet(...a: Parameters<typeof _submitTimesheet>) { return safeAction(() => _submitTimesheet(...a)) }
export async function reopenTimesheet(...a: Parameters<typeof _reopenTimesheet>) { return safeAction(() => _reopenTimesheet(...a)) }
export async function timesheetWeekOf(...a: Parameters<typeof _timesheetWeekOf>) { return safeAction(() => _timesheetWeekOf(...a)) }
