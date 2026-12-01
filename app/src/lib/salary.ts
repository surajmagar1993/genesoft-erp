import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"

/**
 * Salary history (Phase 5 Step 3). `salary_revisions` holds each employee's monthly gross salary from an
 * effective day; payroll pays a whole month at the revision in force on the month's last day (so a revision from
 * the 15th is paid for that whole month; no split within a month). `employees.basic_salary` mirrors the salary in
 * force today, for screens and letters.
 */

type Db = Prisma.TransactionClient | typeof prisma

export const dayDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`)

/** The monthly salary in force on a day for each employee (by effective date; none = not in the map) */
export async function salaryInForce(db: Db, tenantId: string, employeeIds: string[], day: string): Promise<Map<string, number>> {
    if (!employeeIds.length) return new Map()
    const rows = await db.salaryRevision.findMany({
        where: { tenantId, employeeId: { in: employeeIds }, effectiveDate: { lte: dayDate(day) } },
        orderBy: [{ employeeId: "asc" }, { effectiveDate: "desc" }],
        distinct: ["employeeId"],
        select: { employeeId: true, monthlySalary: true },
    })
    return new Map(rows.map((r) => [r.employeeId, Number(r.monthlySalary)]))
}

/**
 * Records a salary from a day (one per day: a second one that day replaces it), then sets the employee's
 * current figure to the salary in force today. Use inside the caller's transaction.
 */
export async function recordSalaryRevision(
    tx: Prisma.TransactionClient,
    r: { tenantId: string; employeeId: string; effectiveDate: string; monthlySalary: number; reason: string | null; createdBy: string | null; today: string },
): Promise<void> {
    // One change at a time per employee, so "previous" and today's figure stay right
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`salary:${r.tenantId}:${r.employeeId}`}))`
    const before = await tx.salaryRevision.findFirst({
        where: { tenantId: r.tenantId, employeeId: r.employeeId, effectiveDate: { lt: dayDate(r.effectiveDate) } },
        orderBy: { effectiveDate: "desc" },
        select: { monthlySalary: true },
    })
    const data = { monthlySalary: r.monthlySalary, previousSalary: before?.monthlySalary ?? null, reason: r.reason, createdBy: r.createdBy }
    await tx.salaryRevision.upsert({
        where: { employeeId_effectiveDate: { employeeId: r.employeeId, effectiveDate: dayDate(r.effectiveDate) } },
        create: { tenantId: r.tenantId, employeeId: r.employeeId, effectiveDate: dayDate(r.effectiveDate), ...data },
        update: data,
    })
    await fixNextPrevious(tx, r.tenantId, r.employeeId, dayDate(r.effectiveDate))
    await syncCurrentSalary(tx, r.tenantId, r.employeeId, r.today)
}

/** The first entry after a day gets the right "previous" again (after one is added, replaced or removed before it) */
export async function fixNextPrevious(tx: Prisma.TransactionClient, tenantId: string, employeeId: string, after: Date): Promise<void> {
    const next = await tx.salaryRevision.findFirst({ where: { tenantId, employeeId, effectiveDate: { gt: after } }, orderBy: { effectiveDate: "asc" } })
    if (!next) return
    const before = await tx.salaryRevision.findFirst({ where: { tenantId, employeeId, effectiveDate: { lt: next.effectiveDate } }, orderBy: { effectiveDate: "desc" }, select: { monthlySalary: true } })
    await tx.salaryRevision.update({ where: { id: next.id }, data: { previousSalary: before?.monthlySalary ?? null } })
}

/**
 * The day a salary typed on the employee form (or in payroll) starts: the joining day when they haven't joined
 * yet or have no salary history (so every month they work has one), else today.
 */
export async function formSalaryDay(tx: Db, tenantId: string, employeeId: string, joining: Date, today: string): Promise<string> {
    const joinDay = joining.toISOString().slice(0, 10)
    if (joinDay > today) return joinDay
    return (await tx.salaryRevision.count({ where: { tenantId, employeeId } })) ? today : joinDay
}

/** When the joining day moves, the first salary entry (dated at the old joining day) moves with it */
export async function moveFirstSalary(tx: Prisma.TransactionClient, tenantId: string, employeeId: string, oldJoining: Date, newJoining: Date): Promise<void> {
    if (oldJoining.getTime() === newJoining.getTime()) return
    const first = await tx.salaryRevision.findFirst({ where: { tenantId, employeeId }, orderBy: { effectiveDate: "asc" } })
    if (!first || first.effectiveDate.toISOString().slice(0, 10) !== oldJoining.toISOString().slice(0, 10)) return
    const day = dayDate(newJoining.toISOString().slice(0, 10))
    // Not past a later entry (that would reorder the history): then HR adjusts it with Revise salary
    if (await tx.salaryRevision.count({ where: { tenantId, employeeId, id: { not: first.id }, effectiveDate: { lte: day } } })) return
    await tx.salaryRevision.update({ where: { id: first.id }, data: { effectiveDate: day } })
}

/** employees.basic_salary = the salary in force today (unchanged when there's no history yet) */
export async function syncCurrentSalary(tx: Db, tenantId: string, employeeId: string, today: string): Promise<void> {
    const now = (await salaryInForce(tx, tenantId, [employeeId], today)).get(employeeId)
    if (now !== undefined) await tx.employee.updateMany({ where: { id: employeeId, tenantId }, data: { basicSalary: now } })
}

/**
 * Daily job: a revision dated in the future becomes today's salary when its day comes.
 * shortcut: compares with the UTC day, not each business's own; payroll doesn't read this figure (it uses
 * salaryInForce), so at most the screens show the old figure for a few hours. Use per-business days if that matters.
 */
export async function applyDueSalaryRevisions(): Promise<number> {
    return prisma.$executeRaw`
        UPDATE employees e SET basic_salary = r.monthly_salary
        FROM (
            SELECT DISTINCT ON (employee_id) employee_id, monthly_salary
            FROM salary_revisions
            WHERE effective_date <= now()
            ORDER BY employee_id, effective_date DESC
        ) r
        WHERE r.employee_id = e.id AND e.basic_salary IS DISTINCT FROM r.monthly_salary`
}
