"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { assertPlanFeature } from "@/lib/plan-limits"
import { patchTenantSettings } from "@/lib/tenant-settings-lock"
import { isUuid } from "@/lib/utils"
import { parseLeaveDate } from "@/lib/leave-days"
import { hasLeavePolicies, weekendDays } from "@/lib/leave-types"

const MODULE = "hr" as const

export interface HolidayRow { id: string; date: string; name: string; isOptional: boolean }

/** HR Settings → Holidays: one calendar year's holidays */
export async function getHolidays(year: number): Promise<{ year: number; policies: boolean; holidays: HolidayRow[] }> {
    const tenantId = await getTenantId(MODULE)
    const y = Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : new Date().getUTCFullYear()
    const [holidays, policies] = await Promise.all([
        prisma.holiday.findMany({ where: { tenantId, date: { gte: new Date(Date.UTC(y, 0, 1)), lt: new Date(Date.UTC(y + 1, 0, 1)) } }, orderBy: { date: "asc" } }),
        hasLeavePolicies(tenantId),
    ])
    return { year: y, policies, holidays: holidays.map((h) => ({ id: h.id, date: h.date.toISOString().slice(0, 10), name: h.name, isOptional: h.isOptional })) }
}

function cleanHoliday(input: { date: string; name: string }) {
    const date = parseLeaveDate(input.date ?? "")
    if (!date) throw new Error("Choose a valid date")
    const name = input.name?.trim() ?? ""
    if (!name || name.length > 80) throw new Error("Enter a holiday name of up to 80 characters")
    return { date, name }
}

async function _saveHoliday(input: { id?: string; date: string; name: string; isOptional: boolean }) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "leave")
    const { date, name } = cleanHoliday(input)
    const existing = input.id ? (isUuid(input.id) ? await prisma.holiday.findFirst({ where: { id: input.id, tenantId } }) : null) : null
    if (input.id && !existing) throw new Error("Holiday not found")
    const clash = await prisma.holiday.findFirst({ where: { tenantId, date, id: existing ? { not: existing.id } : undefined }, select: { name: true } })
    if (clash) throw new Error(`${input.date} is already a holiday (${clash.name})`)
    const data = { date, name, isOptional: !!input.isOptional }
    let id = existing?.id
    try {
        if (existing) {
            const { count } = await prisma.holiday.updateMany({ where: { id: existing.id, tenantId }, data })
            if (!count) throw new Error("Holiday not found")
        } else {
            id = (await prisma.holiday.create({ data: { ...data, tenantId } })).id
        }
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new Error(`${input.date} is already a holiday`)
        throw error
    }
    await logTenantAudit(tenantId, existing ? "HOLIDAY_UPDATED" : "HOLIDAY_ADDED", { metadata: { date: input.date, name } })
    revalidatePath("/hr/settings/holidays")
    return { id }
}

async function _deleteHoliday(id: string) {
    const tenantId = await getTenantManagerId(MODULE)
    const h = isUuid(id) ? await prisma.holiday.findFirst({ where: { id, tenantId } }) : null
    if (!h) throw new Error("Holiday not found")
    const { count } = await prisma.holiday.deleteMany({ where: { id: h.id, tenantId } })
    if (!count) throw new Error("Holiday not found")
    await logTenantAudit(tenantId, "HOLIDAY_DELETED", { metadata: { date: h.date.toISOString().slice(0, 10), name: h.name } })
    revalidatePath("/hr/settings/holidays")
    return { deleted: true }
}

/** Adds holidays from a CSV (date, name, optional); dates that already have a holiday are skipped */
async function _importHolidays(rows: { date: string; name: string; optional?: string | boolean }[]) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "leave")
    if (!Array.isArray(rows) || rows.length === 0) throw new Error("The file has no holidays")
    if (rows.length > 200) throw new Error("Import up to 200 holidays at a time")
    const problems: string[] = []
    const clean: { date: Date; name: string; isOptional: boolean }[] = []
    rows.forEach((r, i) => {
        try {
            const { date, name } = cleanHoliday(r)
            const opt = typeof r.optional === "boolean" ? r.optional : /^(y|yes|true|1|optional)$/i.test(String(r.optional ?? "").trim())
            if (!clean.some((c) => c.date.getTime() === date.getTime())) clean.push({ date, name, isOptional: opt })
        } catch (e) {
            problems.push(`Row ${i + 2}: ${(e as Error).message}`)
        }
    })
    const { count } = await prisma.holiday.createMany({ data: clean.map((c) => ({ ...c, tenantId })), skipDuplicates: true })
    if (count) await logTenantAudit(tenantId, "HOLIDAYS_IMPORTED", { metadata: { count } })
    revalidatePath("/hr/settings/holidays")
    return { added: count, skipped: clean.length - count, problems: problems.slice(0, 10) }
}

/** HR Settings → Work week: weekend days and the leave type comp-off is credited to */
export async function getWorkWeek(): Promise<{ weekend: number[]; compOffLeaveTypeId: string | null; paidTypes: { id: string; name: string }[]; policies: boolean }> {
    const tenantId = await getTenantId(MODULE)
    const [t, paidTypes, policies] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } }),
        prisma.leavePolicy.findMany({ where: { tenantId, isActive: true, isPaid: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
        hasLeavePolicies(tenantId),
    ])
    const id = (t?.settings as { hr?: { compOffLeaveTypeId?: string } } | null)?.hr?.compOffLeaveTypeId ?? null
    return { weekend: weekendDays(t?.settings), compOffLeaveTypeId: id && paidTypes.some((p) => p.id === id) ? id : null, paidTypes, policies }
}

async function _saveWorkWeek(input: { weekend: number[]; compOffLeaveTypeId: string | null }) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "leave")
    const weekend = weekendDays({ hr: { weekend: input.weekend } })
    if (weekend.length > 3) throw new Error("A week needs at least four working days")
    let compOff: string | null = null
    if (input.compOffLeaveTypeId) {
        const t = isUuid(input.compOffLeaveTypeId) ? await prisma.leavePolicy.findFirst({ where: { id: input.compOffLeaveTypeId, tenantId, isPaid: true } }) : null
        if (!t) throw new Error("Choose a paid leave type for comp-off")
        compOff = t.id
    }
    await patchTenantSettings(tenantId, (s) => ({ ...s, hr: { ...((s.hr ?? {}) as Record<string, unknown>), weekend, compOffLeaveTypeId: compOff } }))
    await logTenantAudit(tenantId, "WORK_WEEK_UPDATED", { metadata: { weekend, compOff: !!compOff } })
    revalidatePath("/hr/settings")
    return { weekend }
}

export async function saveHoliday(...args: Parameters<typeof _saveHoliday>) {
    return safeAction(() => _saveHoliday(...args))
}
export async function deleteHoliday(...args: Parameters<typeof _deleteHoliday>) {
    return safeAction(() => _deleteHoliday(...args))
}
export async function importHolidays(...args: Parameters<typeof _importHolidays>) {
    return safeAction(() => _importHolidays(...args))
}
export async function saveWorkWeek(...args: Parameters<typeof _saveWorkWeek>) {
    return safeAction(() => _saveWorkWeek(...args))
}
