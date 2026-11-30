"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId, getTenantRole } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { assertCanActForEmployee } from "@/lib/employee-access"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { assertPlanFeature } from "@/lib/plan-limits"
import { isUuid } from "@/lib/utils"
import { isWorkingDay, leaveYearOf, parseLeaveDate } from "@/lib/leave-days"
import { compOffLeaveType, leaveYearStartMonth, workCalendar } from "@/lib/leave-types"
import { Prisma } from "@prisma/client"

const MODULE = "hr" as const


/** An employee (or a manager for them) asks for comp-off for a weekend or holiday they worked */
async function _requestCompOff(input: { employeeId: string; workedOn: string; halfDay?: boolean; reason: string }) {
    // Self-service like leave: anyone for themselves, HR managers for anyone
    const tenantId = await getTenantId()
    await assertCanActForEmployee(tenantId, input.employeeId)
    await assertPlanFeature(tenantId, "leave")
    const day = parseLeaveDate(input.workedOn ?? "")
    if (!day) throw new Error("Choose the date you worked")
    // Dates only; a day of slack so today counts everywhere east of UTC
    const now = new Date()
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    if (day.getTime() > todayUtc + 86_400_000) throw new Error("Comp-off is for a day already worked")
    if (todayUtc - day.getTime() > 90 * 86_400_000) throw new Error("Ask for comp-off within 90 days of the day worked")
    const reason = input.reason?.trim() ?? ""
    if (!reason || reason.length > 200) throw new Error("Say what you worked on (up to 200 characters)")
    if (!(await compOffLeaveType(tenantId))) throw new Error("Comp-off isn't set up yet: a manager chooses its leave type in HR settings → Work week")
    if (isWorkingDay(day, await workCalendar(tenantId, day, day))) throw new Error(`${input.workedOn} is a working day. Comp-off is for weekends and holidays worked.`)
    const already = () => new Error(`There's already a comp-off request for ${input.workedOn}`)
    const data = { days: input.halfDay ? 0.5 : 1, reason }
    const earlier = await prisma.compOffRequest.findFirst({ where: { tenantId, employeeId: input.employeeId, workedOn: day } })
    let req: { id: string }
    if (earlier) {
        // A rejected or cancelled request for that day can be asked for again (one row per day)
        const { count } = await prisma.compOffRequest.updateMany({
            where: { id: earlier.id, tenantId, status: { in: ["REJECTED", "CANCELLED"] } },
            data: { ...data, status: "PENDING", decidedById: null, decidedAt: null, adjustmentId: null, createdAt: new Date() },
        })
        if (!count) throw already()
        req = earlier
    } else {
        try {
            req = await prisma.compOffRequest.create({ data: { ...data, tenantId, employeeId: input.employeeId, workedOn: day } })
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw already()
            throw error
        }
    }
    revalidatePath("/hr/comp-off")
    revalidatePath("/hr/portal")
    return { id: req.id }
}

export interface CompOffRow { id: string; employeeId: string; employeeName: string; workedOn: string; days: number; reason: string; status: string; createdAt: string }

/** HR → Comp-off: requests to decide (pending first) */
export async function getCompOffRequests(): Promise<{ rows: CompOffRow[]; configured: boolean }> {
    const tenantId = await getTenantId(MODULE)
    const [rows, type] = await Promise.all([
        prisma.compOffRequest.findMany({ where: { tenantId }, orderBy: [{ status: "asc" }, { workedOn: "desc" }], take: 200, include: { employee: { select: { displayName: true } } } }),
        compOffLeaveType(tenantId),
    ])
    return {
        configured: !!type,
        rows: rows.map((r) => ({ id: r.id, employeeId: r.employeeId, employeeName: r.employee.displayName, workedOn: r.workedOn.toISOString().slice(0, 10), days: Number(r.days), reason: r.reason, status: r.status, createdAt: r.createdAt.toISOString() })),
    }
}

/** Approving adds the days to the comp-off leave type's balance (in the leave year of the day worked) */
async function _decideCompOff(id: string, approve: boolean) {
    const tenantId = await getTenantManagerId(MODULE)
    const req = isUuid(id) ? await prisma.compOffRequest.findFirst({ where: { id, tenantId }, include: { employee: { select: { userId: true, displayName: true } } } }) : null
    if (!req) throw new Error("Request not found")
    if (req.status !== "PENDING") throw new Error("This request has already been decided")
    const user = await getCurrentUser()
    // Managers can't decide their own (an admin can), as with leave
    if (user && req.employee.userId === user.id && !["ADMIN", "SUPER_ADMIN"].includes(await getTenantRole())) throw new Error("Ask another manager or an admin to decide on your own comp-off")
    if (approve) await assertPlanFeature(tenantId, "leave")
    const type = approve ? await compOffLeaveType(tenantId) : null
    if (approve && !type) throw new Error("Choose comp-off's leave type in HR settings → Work week first")
    const year = leaveYearOf(req.workedOn, await leaveYearStartMonth(tenantId))
    await prisma.$transaction(async (tx) => {
        // Only one decision, even from two tabs
        const { count } = await tx.compOffRequest.updateMany({ where: { id: req.id, tenantId, status: "PENDING" }, data: { status: approve ? "APPROVED" : "REJECTED", decidedById: user?.id ?? null, decidedAt: new Date() } })
        if (!count) throw new Error("This request has already been decided")
        if (approve && type) {
            const adj = await tx.leaveAdjustment.create({
                data: { tenantId, employeeId: req.employeeId, leaveTypeId: type.id, leaveYear: year, days: req.days, kind: "COMP_OFF", reason: `Comp-off for ${req.workedOn.toISOString().slice(0, 10)}: ${req.reason}`.slice(0, 200), createdById: user?.id ?? null },
            })
            await tx.compOffRequest.updateMany({ where: { id: req.id, tenantId }, data: { adjustmentId: adj.id } })
        }
    })
    await logTenantAudit(tenantId, approve ? "COMP_OFF_APPROVED" : "COMP_OFF_REJECTED", { target: { type: "employee", id: req.employeeId }, metadata: { employee: req.employee.displayName, workedOn: req.workedOn.toISOString().slice(0, 10), days: Number(req.days) } })
    revalidatePath("/hr/comp-off")
    revalidatePath("/hr/leave-balances")
    return { status: approve ? "APPROVED" : "REJECTED" }
}

/** The employee (or a manager) withdraws a request that is still waiting */
async function _cancelCompOff(id: string) {
    const tenantId = await getTenantId()
    const req = isUuid(id) ? await prisma.compOffRequest.findFirst({ where: { id, tenantId } }) : null
    if (!req) throw new Error("Request not found")
    await assertCanActForEmployee(tenantId, req.employeeId)
    const { count } = await prisma.compOffRequest.updateMany({ where: { id: req.id, tenantId, status: "PENDING" }, data: { status: "CANCELLED" } })
    if (!count) throw new Error("Only a request that is still waiting can be cancelled")
    revalidatePath("/hr/comp-off")
    revalidatePath("/hr/portal")
    return { cancelled: true }
}

export async function cancelCompOff(...args: Parameters<typeof _cancelCompOff>) {
    return safeAction(() => _cancelCompOff(...args))
}
export async function requestCompOff(...args: Parameters<typeof _requestCompOff>) {
    return safeAction(() => _requestCompOff(...args))
}
export async function decideCompOff(...args: Parameters<typeof _decideCompOff>) {
    return safeAction(() => _decideCompOff(...args))
}
