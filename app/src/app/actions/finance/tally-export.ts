"use server"

import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { safeAction } from "@/lib/safe-action"
import { businessToday } from "@/lib/attendance"
import { fiscalYearStartFor } from "@/lib/accounting-reports"
import { buildTallyExport, type TallyExportSummary } from "@/lib/tally-export"

/** Export to Tally: anyone with Finance view access (owner decision 2026-12-07); downloads are logged by the route */
const MODULE = "finance"

export interface TallyExportView {
    from: string
    to: string
    today: string
    summary: TallyExportSummary
}

/** What the chosen period exports (default: this financial year up to today) */
async function _getTallyExportView(from?: string, to?: string): Promise<TallyExportView> {
    const tenantId = await getTenantId(MODULE)
    const [{ today }, tenant] = await Promise.all([
        businessToday(tenantId),
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { fiscalYearStart: true } }),
    ])
    const start = from || fiscalYearStartFor(new Date(`${today}T00:00:00Z`), tenant?.fiscalYearStart ?? 1).toISOString().slice(0, 10)
    const end = to || today
    const { summary } = await buildTallyExport(tenantId, start, end)
    return { from: start, to: end, today, summary }
}

export async function getTallyExportView(from?: string, to?: string) {
    return safeAction(() => _getTallyExportView(from, to))
}
