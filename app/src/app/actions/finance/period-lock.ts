"use server"

import { revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getTenantAdminId, getTenantId } from "@/lib/get-tenant-id"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { patchTenantSettings } from "@/lib/tenant-settings-lock"
import { businessToday } from "@/lib/attendance"
import { lockDateFrom } from "@/lib/period-lock"
import { tenantTimeZone } from "@/lib/timezone"

/** Finance members see the lock; only admins change it (moving it back, or removing it, needs a reason) */
const MODULE = "finance"

const realDay = (v: unknown) => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
    const d = new Date(`${v}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null
}

export interface PeriodLockView {
    lockDate: string | null
    today: string
    canChange: boolean
    history: { at: string; by: string | null; from: string | null; to: string | null; reason: string | null }[]
}

async function _getPeriodLock(): Promise<PeriodLockView> {
    const tenantId = await getTenantId(MODULE)
    let canChange = false
    try {
        await getTenantAdminId()
        canChange = true
    } catch (error) {
        unstable_rethrow(error)
    }
    const [t, { today }, logs, zone] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } }),
        businessToday(tenantId),
        prisma.tenantAuditLog.findMany({ where: { tenantId, action: "PERIOD_LOCK_CHANGED" }, orderBy: { createdAt: "desc" }, take: 20, select: { createdAt: true, actorEmail: true, metadata: true } }),
        tenantTimeZone(tenantId),
    ])
    // When it changed, on the business's own calendar
    const at = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: zone })
    return {
        lockDate: lockDateFrom(t?.settings),
        today,
        canChange,
        history: logs.map((l) => {
            const m = (l.metadata ?? {}) as { from?: string | null; to?: string | null; reason?: string | null }
            return { at: at.format(l.createdAt), by: l.actorEmail, from: m.from ?? null, to: m.to ?? null, reason: m.reason ?? null }
        }),
    }
}

/** Sets (or, with null, removes) the lock date. It must be before today; moving it back or removing it needs a reason. */
async function _setPeriodLock(input: { lockDate: string | null; reason?: string }): Promise<{ done: true }> {
    const tenantId = await getTenantAdminId()
    const to = input.lockDate === null ? null : realDay(input.lockDate)
    if (input.lockDate !== null && !to) throw new Error("Choose the last day to lock")
    const { today } = await businessToday(tenantId)
    if (to && to >= today) throw new Error("Lock up to a day before today: documents dated today must stay open")
    const reason = String(input.reason ?? "").trim().slice(0, 500) || null
    let from: string | null = null
    await patchTenantSettings(tenantId, (s) => {
        from = lockDateFrom(s)
        if (from === to) throw new Error("That is already the lock date")
        // Opening up a locked period (moving the date back or removing it) is recorded with why
        if (from && (!to || to < from) && !reason) throw new Error("Say why the locked period is being opened (it is kept in the activity log)")
        const books = { ...((s.books ?? {}) as Record<string, unknown>) }
        if (to) books.lockDate = to
        else delete books.lockDate
        return { ...s, books }
    })
    await logTenantAudit(tenantId, "PERIOD_LOCK_CHANGED", { metadata: { from, to, reason } })
    revalidatePath("/finance/lock")
    return { done: true }
}

export async function getPeriodLock(...a: Parameters<typeof _getPeriodLock>) { return safeAction(() => _getPeriodLock(...a)) }
export async function setPeriodLock(...a: Parameters<typeof _setPeriodLock>) { return safeAction(() => _setPeriodLock(...a)) }
