import { prisma } from "@/lib/prisma"
import { getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"
import { dayDate } from "@/lib/attendance-days"
import type { ShiftRule } from "@/lib/shift-rules"

/** Whether the plan includes shifts (Admin → Pricing → HR: shifts) */
export async function hasShifts(tenantId: string): Promise<boolean> {
    const [plan, config] = await Promise.all([getEffectivePlan(tenantId), getPlanConfig()])
    return planAllows(config, plan.tier, "shifts")
}

export type ShiftForDay = ShiftRule & { id: string; name: string }

/**
 * The shift an employee works on a day (yyyy-mm-dd): their latest assignment on or before it, else the business's
 * default shift; null when there is none or the plan has no shifts.
 */
export async function shiftFor(tenantId: string, employeeId: string, day: string): Promise<ShiftForDay | null> {
    if (!(await hasShifts(tenantId))) return null
    // The latest assignment decides; if its shift has been switched off, the default applies (not an older shift)
    const a = await prisma.shiftAssignment.findFirst({
        where: { tenantId, employeeId, fromDate: { lte: dayDate(day) } },
        orderBy: { fromDate: "desc" },
        include: { shift: true },
    })
    const s = a?.shift.isActive ? a.shift : await prisma.shift.findFirst({ where: { tenantId, isDefault: true, isActive: true } })
    return s ? { id: s.id, name: s.name, startTime: s.startTime, endTime: s.endTime, graceMinutes: s.graceMinutes, breakMinutes: s.breakMinutes, halfDayBelowHours: s.halfDayBelowHours == null ? null : Number(s.halfDayBelowHours) } : null
}
