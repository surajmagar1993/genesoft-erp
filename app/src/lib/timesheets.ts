import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"

type Db = typeof prisma | Prisma.TransactionClient

/** Statuses that freeze a week's entries (waiting for approval, or approved) */
export const LOCKED_WEEK = ["SUBMITTED", "APPROVED"]

/** Monday (UTC midnight) of the week a work date falls in. Work dates are stored as UTC calendar days. */
export function weekStartOf(d: Date | string): Date {
    const day = typeof d === "string" ? new Date(`${d.slice(0, 10)}T00:00:00Z`) : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
    if (Number.isNaN(day.getTime())) throw new Error("Enter a valid date")
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
    return day
}

export const weekKey = (d: Date) => d.toISOString().slice(0, 10)
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)
/** A week's entries: work_date is a timestamp, so up to (not including) the next Monday */
export const weekRange = (start: Date) => ({ gte: start, lt: addDays(start, 7) })

/** Refuses a change to a person's time in a week that was submitted or approved */
// shortcut: no row lock, so an entry saved in the same instant as a Submit can slip into that week; lock the timesheet row if that ever matters
export async function assertWeekOpen(db: Db, tenantId: string, employeeId: string, workDate: Date | string): Promise<void> {
    const sheet = await db.timesheet.findFirst({ where: { tenantId, employeeId, weekStart: weekStartOf(workDate) }, select: { status: true } })
    if (sheet && LOCKED_WEEK.includes(sheet.status)) {
        throw new Error(sheet.status === "APPROVED" ? "This week's timesheet is approved: reopen it first" : "This week's timesheet is waiting for approval: withdraw it first")
    }
}

/**
 * Time entries that may be invoiced, by each week's own state: never from a week waiting for approval or rejected;
 * with a timesheet approval rule, only from approved weeks (owner decision 2026-12-02). Inside the invoice's
 * transaction pass `lock` so a Reopen can't slip in between this check and marking the hours billed.
 */
export async function billableEntries<T extends { employeeId: string; workDate: Date }>(db: Db, tenantId: string, entries: T[], lock = false): Promise<T[]> {
    if (!entries.length) return entries
    const employeeIds = [...new Set(entries.map((e) => e.employeeId))]
    if (lock) await db.$queryRaw`SELECT id FROM timesheets WHERE tenant_id = ${tenantId}::uuid AND employee_id = ANY(${employeeIds}::uuid[]) FOR UPDATE`
    const [rules, sheets] = await Promise.all([
        db.approvalRule.count({ where: { tenantId, docType: "TIMESHEET" } }),
        db.timesheet.findMany({ where: { tenantId, employeeId: { in: employeeIds } }, select: { employeeId: true, weekStart: true, status: true } }),
    ])
    const status = new Map(sheets.map((t) => [`${t.employeeId}:${weekKey(t.weekStart)}`, t.status]))
    return entries.filter((e) => {
        const s = status.get(`${e.employeeId}:${weekKey(weekStartOf(e.workDate))}`) ?? "DRAFT"
        return rules ? s === "APPROVED" : s === "DRAFT" || s === "APPROVED"
    })
}
