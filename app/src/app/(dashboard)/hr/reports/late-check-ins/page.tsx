import { getTenantManagerId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { isYmd } from "@/lib/ageing"
import { lateCheckIns } from "@/lib/report-hr"
import { ReportShell } from "@/components/reports/report-shell"
import { DateFilter, ReportFilters } from "@/components/reports/report-filters"

export const dynamic = "force-dynamic"

export default async function LateCheckInsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
    const tenantId = await getTenantManagerId("hr")
    const sp = await searchParams
    const { today } = await businessToday(tenantId)
    const to = isYmd(sp.to) ? sp.to : today
    const from = isYmd(sp.from) && sp.from <= to ? sp.from : `${to.slice(0, 8)}01`
    const rows = await lateCheckIns(tenantId, from, to)
    return (
        <ReportShell
            title="Late check-ins"
            description={`Check-ins after the shift start from ${from} to ${to} (only for people on a shift).`}
            filters={<ReportFilters><DateFilter name="from" label="From" value={from} /><DateFilter name="to" label="To" value={to} /></ReportFilters>}
            columns={[{ key: "date", label: "Date" }, { key: "employee", label: "Employee" }, { key: "number", label: "No." }, { key: "checkIn", label: "Checked in" }, { key: "lateMinutes", label: "Minutes late", kind: "number" }]}
            rows={rows.map((r) => ({ ...r }))}
            totals={{ date: "Total", lateMinutes: rows.reduce((s, r) => s + r.lateMinutes, 0) }}
            currency=""
            csvName={`late-check-ins-${from}-to-${to}`}
            empty="Nobody checked in late in this period."
        />
    )
}
