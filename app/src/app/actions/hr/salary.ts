"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantManagerId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { assertPlanFeature } from "@/lib/plan-limits"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { businessToday } from "@/lib/attendance"
import { roundMoney } from "@/lib/gst-engine"
import { isUuid } from "@/lib/utils"
import { fixNextPrevious, recordSalaryRevision, syncCurrentSalary } from "@/lib/salary"

/** Salary history and revisions: Full HR (pay is never shown to anyone else) */
const MODULE = "hr"
const FEATURE = "lifecycle" as const

const realDay = (v: unknown) => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
    const d = new Date(`${v}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null
}

export interface SalaryRevisionRow { id: string; effectiveDate: string; monthlySalary: number; previousSalary: number | null; reason: string | null; inForce: boolean; upcoming: boolean }

async function _listSalaryRevisions(employeeId: string): Promise<{ currency: string; today: string; rows: SalaryRevisionRow[] }> {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const e = isUuid(employeeId) ? await prisma.employee.findFirst({ where: { id: employeeId, tenantId }, select: { currencyCode: true } }) : null
    if (!e) throw new Error("Employee not found")
    const [{ today }, rows] = await Promise.all([
        businessToday(tenantId),
        prisma.salaryRevision.findMany({ where: { tenantId, employeeId }, orderBy: { effectiveDate: "desc" } }),
    ])
    const current = rows.find((r) => r.effectiveDate.toISOString().slice(0, 10) <= today)?.id
    return {
        currency: e.currencyCode,
        today,
        rows: rows.map((r) => {
            const day = r.effectiveDate.toISOString().slice(0, 10)
            return { id: r.id, effectiveDate: day, monthlySalary: Number(r.monthlySalary), previousSalary: r.previousSalary === null ? null : Number(r.previousSalary), reason: r.reason, inForce: r.id === current, upcoming: day > today }
        }),
    }
}

async function _reviseSalary(input: { employeeId: string; effectiveDate: string; monthlySalary: number; reason?: string }): Promise<{ done: true }> {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    await assertTenantRefs(tenantId, { employee: input.employeeId })
    const effectiveDate = realDay(input.effectiveDate)
    if (!effectiveDate) throw new Error("Choose the day the new salary starts")
    const amount = roundMoney(Number(input.monthlySalary))
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter the new monthly gross salary")
    if (amount > 1e12) throw new Error("That salary is too large")
    const e = await prisma.employee.findFirstOrThrow({ where: { id: input.employeeId, tenantId }, select: { joiningDate: true } })
    if (effectiveDate < e.joiningDate.toISOString().slice(0, 10)) throw new Error("A salary can't start before the joining date")
    const reason = String(input.reason ?? "").trim().slice(0, 300) || null
    const [{ today }, user] = await Promise.all([businessToday(tenantId), getCurrentUser()])
    await prisma.$transaction((tx) => recordSalaryRevision(tx, { tenantId, employeeId: input.employeeId, effectiveDate, monthlySalary: amount, reason, createdBy: user?.id ?? null, today }))
    await logTenantAudit(tenantId, "SALARY_REVISED", { target: { type: "employee", id: input.employeeId }, metadata: { effectiveDate, reason } }) // amount left out of the log on purpose
    revalidatePath(`/hr/employees/${input.employeeId}`)
    return { done: true }
}

/** Removes a revision entered by mistake (never the only one); today's salary follows. Pay runs already made keep their figures. */
async function _deleteSalaryRevision(id: string): Promise<{ done: true }> {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const r = isUuid(id) ? await prisma.salaryRevision.findFirst({ where: { id, tenantId } }) : null
    if (!r) throw new Error("Salary entry not found")
    const { today } = await businessToday(tenantId)
    await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`salary:${tenantId}:${r.employeeId}`}))`
        // The first entry stays (from joining), so every month worked keeps a salary
        if (!(await tx.salaryRevision.count({ where: { tenantId, employeeId: r.employeeId, effectiveDate: { lt: r.effectiveDate } } }))) throw new Error("The first salary entry can't be deleted. Revise the salary instead.")
        await tx.salaryRevision.deleteMany({ where: { id, tenantId } })
        await fixNextPrevious(tx, tenantId, r.employeeId, r.effectiveDate)
        await syncCurrentSalary(tx, tenantId, r.employeeId, today)
    })
    await logTenantAudit(tenantId, "SALARY_REVISION_DELETED", { target: { type: "employee", id: r.employeeId }, metadata: { effectiveDate: r.effectiveDate.toISOString().slice(0, 10) } })
    revalidatePath(`/hr/employees/${r.employeeId}`)
    return { done: true }
}

export async function listSalaryRevisions(...a: Parameters<typeof _listSalaryRevisions>) { return safeAction(() => _listSalaryRevisions(...a)) }
export async function reviseSalary(...a: Parameters<typeof _reviseSalary>) { return safeAction(() => _reviseSalary(...a)) }
export async function deleteSalaryRevision(...a: Parameters<typeof _deleteSalaryRevision>) { return safeAction(() => _deleteSalaryRevision(...a)) }
