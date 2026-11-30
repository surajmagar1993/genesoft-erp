"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { assertPlanFeature } from "@/lib/plan-limits"
import { isUuid } from "@/lib/utils"
import { parseLeaveDate } from "@/lib/leave-days"
import { isClockTime, shiftHours } from "@/lib/shift-rules"
import { dayDate } from "@/lib/attendance-days"
import { businessToday } from "@/lib/attendance"
import { hasShifts } from "@/lib/shifts"

const MODULE = "hr" as const

export interface ShiftRow {
    id: string
    name: string
    startTime: string
    endTime: string
    graceMinutes: number
    breakMinutes: number
    halfDayBelowHours: number | null
    isDefault: boolean
    isActive: boolean
    plannedHours: number
    /** People on it today */
    people: number
}

const toRow = (s: Prisma.ShiftGetPayload<object>, people = 0): ShiftRow => ({
    id: s.id, name: s.name, startTime: s.startTime, endTime: s.endTime, graceMinutes: s.graceMinutes, breakMinutes: s.breakMinutes,
    halfDayBelowHours: s.halfDayBelowHours == null ? null : Number(s.halfDayBelowHours), isDefault: s.isDefault, isActive: s.isActive,
    plannedHours: Math.round(shiftHours(s) * 100) / 100, people,
})

/** Each employee's own shift today, as attendance uses it: their latest assignment on or before today, if that shift is still on */
async function currentShiftIds(tenantId: string, today: string): Promise<Map<string, string>> {
    const rows = await prisma.shiftAssignment.findMany({ where: { tenantId, fromDate: { lte: dayDate(today) } }, orderBy: { fromDate: "asc" }, select: { employeeId: true, shiftId: true, shift: { select: { isActive: true } } } })
    const latest = new Map(rows.map((r) => [r.employeeId, r]))
    return new Map([...latest].filter(([, r]) => r.shift.isActive).map(([e, r]) => [e, r.shiftId]))
}

/** HR Settings → Shifts */
export async function getShifts(): Promise<{ shifts: ShiftRow[]; enabled: boolean }> {
    const tenantId = await getTenantId(MODULE)
    const [shifts, enabled, { today }] = await Promise.all([prisma.shift.findMany({ where: { tenantId }, orderBy: [{ isActive: "desc" }, { name: "asc" }] }), hasShifts(tenantId), businessToday(tenantId)])
    const current = await currentShiftIds(tenantId, today)
    const count = (id: string) => [...current.values()].filter((v) => v === id).length
    return { enabled, shifts: shifts.map((s) => toRow(s, count(s.id))) }
}

/** One shift, who is on it today, and the people who can be put on it */
export async function getShift(id: string) {
    const tenantId = await getTenantId(MODULE)
    const [enabled, { today }] = await Promise.all([hasShifts(tenantId), businessToday(tenantId)])
    if (!isUuid(id)) return null
    const s = await prisma.shift.findFirst({ where: { id, tenantId } })
    if (!s) return null
    const [current, employees] = await Promise.all([
        currentShiftIds(tenantId, today),
        prisma.employee.findMany({ where: { tenantId, status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] } }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true, employeeNumber: true } }),
    ])
    return {
        enabled, today,
        shift: toRow(s, [...current.values()].filter((v) => v === s.id).length),
        employees: employees.map((e) => ({ id: e.id, name: e.displayName, number: e.employeeNumber, onThisShift: current.get(e.id) === s.id, hasOwnShift: current.has(e.id) })),
    }
}

export interface ShiftInput {
    id?: string
    name: string
    startTime: string
    endTime: string
    graceMinutes: number
    breakMinutes: number
    halfDayBelowHours: number | null
    isDefault: boolean
    isActive: boolean
}

async function _saveShift(input: ShiftInput) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "shifts")
    const name = input.name?.trim() ?? ""
    if (!name || name.length > 60) throw new Error("Enter a shift name of up to 60 characters")
    if (!isClockTime(input.startTime) || !isClockTime(input.endTime)) throw new Error("Enter the start and end as hours and minutes")
    if (input.startTime === input.endTime) throw new Error("The shift needs to end at a different time from its start")
    const whole = (v: unknown, max: number, label: string) => {
        const n = Number(v)
        if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(`${label} must be a whole number from 0 to ${max}`)
        return n
    }
    const graceMinutes = whole(input.graceMinutes, 120, "Grace minutes")
    const breakMinutes = whole(input.breakMinutes, 240, "Break minutes")
    if (shiftHours({ startTime: input.startTime, endTime: input.endTime, breakMinutes }) <= 0) throw new Error("The break is as long as the shift")
    let half: number | null = null
    if (input.halfDayBelowHours != null && (input.halfDayBelowHours as unknown) !== "") {
        half = Number(input.halfDayBelowHours)
        if (!Number.isFinite(half) || half <= 0 || half > 24) throw new Error("The half-day mark is hours between 0 and 24, or empty")
    }
    const existing = input.id ? (isUuid(input.id) ? await prisma.shift.findFirst({ where: { id: input.id, tenantId } }) : null) : null
    if (input.id && !existing) throw new Error("Shift not found")
    const clash = await prisma.shift.findFirst({ where: { tenantId, name: { equals: name, mode: "insensitive" }, id: existing ? { not: existing.id } : undefined }, select: { id: true } })
    if (clash) throw new Error(`There's already a shift called ${name}`)
    const data = { name, startTime: input.startTime, endTime: input.endTime, graceMinutes, breakMinutes, halfDayBelowHours: half, isDefault: !!input.isDefault && !!input.isActive, isActive: !!input.isActive }
    const id = await prisma.$transaction(async (tx) => {
        // One default shift: saves for the same business wait for each other
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`shifts:${tenantId}`}))`
        if (data.isDefault) await tx.shift.updateMany({ where: { tenantId, isDefault: true, id: existing ? { not: existing.id } : undefined }, data: { isDefault: false } })
        if (existing) {
            const { count } = await tx.shift.updateMany({ where: { id: existing.id, tenantId }, data })
            if (!count) throw new Error("Shift not found")
            return existing.id
        }
        return (await tx.shift.create({ data: { ...data, tenantId } })).id
    })
    await logTenantAudit(tenantId, existing ? "SHIFT_UPDATED" : "SHIFT_CREATED", { metadata: { name } })
    revalidatePath("/hr/settings/shifts")
    return { id }
}

/** Deletes a shift nobody was ever put on and no day was recorded against; otherwise switch it off */
async function _deleteShift(id: string) {
    const tenantId = await getTenantManagerId(MODULE)
    const s = isUuid(id) ? await prisma.shift.findFirst({ where: { id, tenantId } }) : null
    if (!s) throw new Error("Shift not found")
    // Only if nobody was put on it and no day was recorded against it (the default shift applies without assignments)
    const { count } = await prisma.shift.deleteMany({ where: { id: s.id, tenantId, assignments: { none: {} }, attendances: { none: {} } } })
    if (!count) throw new Error(`${s.name} has been used. Switch it off instead, so attendance history keeps it.`)
    await logTenantAudit(tenantId, "SHIFT_DELETED", { metadata: { name: s.name } })
    revalidatePath("/hr/settings/shifts")
    return { deleted: true }
}

/** Puts employees on a shift from a date (a later date's assignment takes over from then) */
async function _assignShift(input: { shiftId: string; employeeIds: string[]; fromDate: string }) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "shifts")
    const from = parseLeaveDate(input.fromDate ?? "")
    if (!from) throw new Error("Choose the date the shift starts from")
    const ids = [...new Set(input.employeeIds ?? [])].filter(isUuid).slice(0, 500)
    if (!ids.length) throw new Error("Choose who works this shift")
    const s = isUuid(input.shiftId) ? await prisma.shift.findFirst({ where: { id: input.shiftId, tenantId, isActive: true } }) : null
    if (!s) throw new Error("Shift not found or switched off")
    const employees = await prisma.employee.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true } })
    if (employees.length !== ids.length) throw new Error("Some of those employees aren't in this business")
    await prisma.$transaction(ids.map((employeeId) => prisma.shiftAssignment.upsert({
        where: { employeeId_fromDate: { employeeId, fromDate: from } },
        create: { tenantId, employeeId, shiftId: s.id, fromDate: from },
        update: { shiftId: s.id },
    })))
    await logTenantAudit(tenantId, "SHIFT_ASSIGNED", { metadata: { shift: s.name, people: ids.length, from: input.fromDate } })
    revalidatePath("/hr/settings/shifts")
    return { assigned: ids.length }
}

export async function saveShift(...args: Parameters<typeof _saveShift>) {
    return safeAction(() => _saveShift(...args))
}
export async function deleteShift(...args: Parameters<typeof _deleteShift>) {
    return safeAction(() => _deleteShift(...args))
}
export async function assignShift(...args: Parameters<typeof _assignShift>) {
    return safeAction(() => _assignShift(...args))
}
