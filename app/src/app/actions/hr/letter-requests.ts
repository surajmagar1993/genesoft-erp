"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { findOwnEmployeeId } from "@/lib/employee-access"
import { assertPlanFeature, getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { isUuid } from "@/lib/utils"
import { LETTER_KINDS, isRequestableKind, type LetterKind } from "@/lib/letters"

/** Employees ask for letters (self-service, module-free); Full HR answers (issue through Issue letter, or decline) */
const MODULE = "hr"
const FEATURE = "lifecycle" as const
const MAX_WAITING = 5

export interface LetterRequestRow {
    id: string
    employeeId: string
    employee: string
    kind: string
    kindLabel: string
    purpose: string
    status: "PENDING" | "ISSUED" | "DECLINED"
    letterId: string | null
    declineReason: string | null
    requestedAt: string
    decidedAt: string | null
}

type Raw = { id: string; employeeId: string; kind: string; purpose: string; status: string; letterId: string | null; declineReason: string | null; createdAt: Date; decidedAt: Date | null; employee: { displayName: string } }
const row = (r: Raw): LetterRequestRow => ({
    id: r.id, employeeId: r.employeeId, employee: r.employee.displayName, kind: r.kind, kindLabel: LETTER_KINDS[r.kind as LetterKind] ?? r.kind, purpose: r.purpose,
    status: r.status as LetterRequestRow["status"], letterId: r.letterId, declineReason: r.declineReason, requestedAt: r.createdAt.toISOString(), decidedAt: r.decidedAt?.toISOString() ?? null,
})

/** The signed-in employee (current staff only), on a plan with HR lifecycle */
async function self() {
    const tenantId = await getTenantId()
    const [plan, config] = await Promise.all([getEffectivePlan(tenantId), getPlanConfig()])
    if (!planAllows(config, plan.tier, MODULE) || !planAllows(config, plan.tier, FEATURE)) throw new Error("Letter requests aren't included in your plan")
    const employeeId = await findOwnEmployeeId(tenantId)
    return { tenantId, employeeId }
}

async function _requestLetter(input: { kind: string; purpose: string }): Promise<{ id: string }> {
    const { tenantId, employeeId } = await self()
    if (!employeeId) throw new Error("Your account isn't linked to an employee record. Ask HR.")
    const e = await prisma.employee.findFirstOrThrow({ where: { id: employeeId, tenantId }, select: { status: true } })
    if (e.status === "RESIGNED" || e.status === "TERMINATED") throw new Error("Ask HR directly for letters after leaving")
    if (!isRequestableKind(input.kind)) throw new Error("Choose the letter you need")
    const purpose = String(input.purpose ?? "").trim().slice(0, 300)
    if (!purpose) throw new Error("Say what the letter is for")
    const user = await getCurrentUser()
    const r = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`letter-requests:${tenantId}:${employeeId}`}))`
        if ((await tx.letterRequest.count({ where: { tenantId, employeeId, status: "PENDING" } })) >= MAX_WAITING) throw new Error(`You have ${MAX_WAITING} requests waiting already`)
        return tx.letterRequest.create({ data: { tenantId, employeeId, kind: input.kind, purpose, requestedBy: user?.id ?? null }, select: { id: true } })
    })
    await logTenantAudit(tenantId, "LETTER_REQUESTED", { target: { type: "employee", id: employeeId }, metadata: { kind: input.kind } })
    revalidatePath("/hr/letter-requests")
    return r
}

/** My Space: my requests, newest first */
async function _myLetterRequests(): Promise<LetterRequestRow[]> {
    const { tenantId, employeeId } = await self()
    if (!employeeId) return []
    const rows = await prisma.letterRequest.findMany({ where: { tenantId, employeeId }, include: { employee: { select: { displayName: true } } }, orderBy: { createdAt: "desc" }, take: 50 })
    return rows.map(row)
}

/** HR: waiting requests first (oldest first), then answered ones from the last 90 days */
async function _listLetterRequests(): Promise<LetterRequestRow[]> {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const since = new Date(Date.now() - 90 * 86_400_000)
    const [waiting, answered] = await Promise.all([
        prisma.letterRequest.findMany({ where: { tenantId, status: "PENDING" }, include: { employee: { select: { displayName: true } } }, orderBy: { createdAt: "asc" }, take: 200 }),
        prisma.letterRequest.findMany({ where: { tenantId, status: { not: "PENDING" }, decidedAt: { gte: since } }, include: { employee: { select: { displayName: true } } }, orderBy: { decidedAt: "desc" }, take: 200 }),
    ])
    return [...waiting, ...answered].map(row)
}

async function _declineLetterRequest(id: string, reason: string): Promise<{ done: true }> {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const why = String(reason ?? "").trim().slice(0, 500)
    if (!why) throw new Error("Say why the letter can't be issued")
    const r = isUuid(id) ? await prisma.letterRequest.findFirst({ where: { id, tenantId }, select: { employeeId: true, kind: true } }) : null
    if (!r) throw new Error("Letter request not found")
    const user = await getCurrentUser()
    const { count } = await prisma.letterRequest.updateMany({ where: { id, tenantId, status: "PENDING" }, data: { status: "DECLINED", declineReason: why, decidedBy: user?.id ?? null, decidedAt: new Date() } })
    if (!count) throw new Error("This request has already been answered")
    await logTenantAudit(tenantId, "LETTER_REQUEST_DECLINED", { target: { type: "employee", id: r.employeeId }, metadata: { kind: r.kind } })
    revalidatePath("/hr/letter-requests")
    return { done: true }
}

export async function requestLetter(...a: Parameters<typeof _requestLetter>) { return safeAction(() => _requestLetter(...a)) }
export async function myLetterRequests(...a: Parameters<typeof _myLetterRequests>) { return safeAction(() => _myLetterRequests(...a)) }
export async function listLetterRequests(...a: Parameters<typeof _listLetterRequests>) { return safeAction(() => _listLetterRequests(...a)) }
export async function declineLetterRequest(...a: Parameters<typeof _declineLetterRequest>) { return safeAction(() => _declineLetterRequest(...a)) }
