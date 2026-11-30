"use server"

import { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { isUuid } from "@/lib/utils"
import { hasLeavePolicies, suggestedLeaveTypes, toLeaveTypeRow, type LeaveTypeRow } from "@/lib/leave-types"
import { legacyTypeFor } from "@/lib/leave-days"

const MODULE = "hr" as const

/** HR Settings → Leave types: every type with how often it is used */
export async function getLeaveTypes(): Promise<{ types: LeaveTypeRow[]; policies: boolean }> {
    const tenantId = await getTenantId(MODULE)
    const [types, counts, policies] = await Promise.all([
        prisma.leavePolicy.findMany({ where: { tenantId }, orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }] }),
        prisma.leave.groupBy({ by: ["leaveTypeId"], where: { tenantId, leaveTypeId: { not: null } }, _count: { _all: true } }),
        hasLeavePolicies(tenantId),
    ])
    const used = new Map(counts.map((c) => [c.leaveTypeId, c._count._all]))
    return { types: types.map((t) => toLeaveTypeRow(t, used.get(t.id) ?? 0)), policies }
}

export async function getLeaveType(id: string): Promise<{ type: LeaveTypeRow | null; policies: boolean }> {
    const tenantId = await getTenantId(MODULE)
    if (!isUuid(id)) return { type: null, policies: false }
    const [t, used, policies] = await Promise.all([
        prisma.leavePolicy.findFirst({ where: { id, tenantId } }),
        prisma.leave.count({ where: { tenantId, leaveTypeId: id } }),
        hasLeavePolicies(tenantId),
    ])
    return { type: t ? toLeaveTypeRow(t, used) : null, policies }
}

/** The active types to pick from when asking for leave (any member: the employee portal is module-free) */
export async function getActiveLeaveTypes(): Promise<{ id: string; name: string; code: string; isPaid: boolean; allowHalfDay: boolean }[]> {
    const tenantId = await getTenantId()
    return prisma.leavePolicy.findMany({
        where: { tenantId, isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true, code: true, isPaid: true, allowHalfDay: true },
    })
}

export interface LeaveTypeInput {
    id?: string
    name: string
    code: string
    color?: string | null
    isPaid: boolean
    yearlyDays: number
    accrual: "YEARLY" | "MONTHLY"
    carryForwardDays: number
    allowHalfDay: boolean
    documentAfterDays?: number | null
    isActive: boolean
}

const days = (v: unknown, label: string) => {
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0 || n > 366 || Math.round(n * 2) !== n * 2) throw new Error(`${label} must be between 0 and 366, in whole or half days`)
    return n
}

async function _saveLeaveType(input: LeaveTypeInput) {
    const tenantId = await getTenantManagerId(MODULE)
    const name = input.name?.trim() ?? ""
    const code = input.code?.trim().toUpperCase() ?? ""
    if (!name || name.length > 60) throw new Error("Enter a name of up to 60 characters")
    if (!/^[A-Z0-9]{1,10}$/.test(code)) throw new Error("The code is 1 to 10 letters or digits")
    const color = input.color?.trim() || null
    if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error("Pick a colour")
    if (input.accrual !== "YEARLY" && input.accrual !== "MONTHLY") throw new Error("Choose how the days build up")
    const doc = input.documentAfterDays == null || (input.documentAfterDays as unknown) === "" ? null : Math.floor(Number(input.documentAfterDays))
    if (doc !== null && (!Number.isFinite(doc) || doc < 1 || doc > 366)) throw new Error("Ask for a document after 1 to 366 days, or leave it empty")

    const existing = input.id ? await prisma.leavePolicy.findFirst({ where: { id: input.id, tenantId } }) : null
    if (input.id && !existing) throw new Error("Leave type not found")

    // Allowance rules are part of the plan's leave policies; without them they stay as they are
    const policy = (await hasLeavePolicies(tenantId))
        ? {
              yearlyDays: input.isPaid ? days(input.yearlyDays, "Days a year") : 0,
              accrual: input.accrual,
              carryForwardDays: input.isPaid ? days(input.carryForwardDays, "Carry forward") : 0,
              documentAfterDays: doc,
          }
        : {}
    // Unpaid leave never has an allowance, whatever the plan
    const data = { name, code, color, isPaid: !!input.isPaid, allowHalfDay: !!input.allowHalfDay, isActive: !!input.isActive, ...policy, ...(input.isPaid ? {} : { yearlyDays: 0, carryForwardDays: 0 }) }
    const clash = await prisma.leavePolicy.findFirst({
        where: { tenantId, id: existing ? { not: existing.id } : undefined, OR: [{ name: { equals: name, mode: "insensitive" } }, { code }] },
        select: { name: true, code: true },
    })
    if (clash) throw new Error(clash.code === code ? `${clash.name} already uses the code ${code}` : `There's already a leave type called ${clash.name}`)

    try {
        const saved = existing
            ? await prisma.$transaction(async (tx) => {
                  const t = await tx.leavePolicy.update({ where: { id: existing.id }, data })
                  // Paid ↔ unpaid: its open and approved requests follow, so payroll's loss of pay matches
                  if (existing.isPaid !== t.isPaid) {
                      await tx.leave.updateMany({ where: { tenantId, leaveTypeId: t.id, status: { in: ["PENDING", "APPROVED"] } }, data: { type: legacyTypeFor(t) } })
                  }
                  return t
              })
            : await prisma.leavePolicy.create({ data: { ...data, tenantId, sortOrder: (await prisma.leavePolicy.count({ where: { tenantId } })) + 1 } })
        await logTenantAudit(tenantId, existing ? "LEAVE_TYPE_UPDATED" : "LEAVE_TYPE_CREATED", { metadata: { name: saved.name } })
        revalidatePath("/hr/settings/leave-types")
        return { id: saved.id }
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new Error("Another leave type already has this name or code")
        throw error
    }
}

/** Deletes a leave type nobody has used; a used one is switched off instead (its requests keep it) */
async function _deleteLeaveType(id: string) {
    const tenantId = await getTenantManagerId(MODULE)
    const t = isUuid(id) ? await prisma.leavePolicy.findFirst({ where: { id, tenantId } }) : null
    if (!t) throw new Error("Leave type not found")
    const inUse = (n: number) => new Error(`${t.name} is used by ${n} leave request${n === 1 ? "" : "s"}. Switch it off instead, so those requests keep it.`)
    const used = await prisma.leave.count({ where: { tenantId, leaveTypeId: id } })
    if (used) throw inUse(used)
    if (await prisma.leaveAdjustment.count({ where: { tenantId, leaveTypeId: id } })) throw new Error(`${t.name} has balance adjustments. Switch it off instead, so they are kept.`)
    // Only if still unused (a request or adjustment may have arrived since the counts)
    const { count } = await prisma.leavePolicy.deleteMany({ where: { id: t.id, tenantId, leaves: { none: {} }, adjustments: { none: {} } } })
    if (!count) {
        const n = await prisma.leave.count({ where: { tenantId, leaveTypeId: id } })
        throw n ? inUse(n) : new Error(`${t.name} has balance adjustments. Switch it off instead, so they are kept.`)
    }
    await logTenantAudit(tenantId, "LEAVE_TYPE_DELETED", { metadata: { name: t.name } })
    revalidatePath("/hr/settings/leave-types")
    return { deleted: true }
}

/** Adds the suggested starter types for the business's country (names only); ones it already has are skipped */
async function _addSuggestedLeaveTypes() {
    const tenantId = await getTenantManagerId(MODULE)
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { countryCode: true } })
    const start = await prisma.leavePolicy.count({ where: { tenantId } })
    const { count } = await prisma.leavePolicy.createMany({
        data: suggestedLeaveTypes(tenant?.countryCode).map((s, i) => ({ ...s, tenantId, sortOrder: start + i + 1 })),
        skipDuplicates: true,
    })
    if (count) await logTenantAudit(tenantId, "LEAVE_TYPES_SUGGESTED_ADDED", { metadata: { count } })
    revalidatePath("/hr/settings/leave-types")
    return { added: count }
}

export async function saveLeaveType(...args: Parameters<typeof _saveLeaveType>) {
    return safeAction(() => _saveLeaveType(...args))
}
export async function deleteLeaveType(...args: Parameters<typeof _deleteLeaveType>) {
    return safeAction(() => _deleteLeaveType(...args))
}
export async function addSuggestedLeaveTypes() {
    return safeAction(() => _addSuggestedLeaveTypes())
}
