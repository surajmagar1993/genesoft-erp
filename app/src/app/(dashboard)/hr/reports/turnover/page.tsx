import { getTenantManagerId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { turnover } from "@/lib/report-hr"
import { ReportShell } from "@/components/reports/report-shell"
import { ReportFilters, SelectFilter } from "@/components/reports/report-filters"

export const metadata = { title: "Joiners and leavers | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function TurnoverPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
    const tenantId = await getTenantManagerId("hr")
    const sp = await searchParams
    const thisYear = Number((await businessToday(tenantId)).today.slice(0, 4))
    const years = Array.from({ length: 6 }, (_, i) => thisYear - i)
    const year = years.includes(Number(sp.year)) ? Number(sp.year) : thisYear
    const t = await turnover(tenantId, year)
    return (
        <ReportShell
            title="Joiners and leavers"
            description={`Each month of ${year}: who joined, who left (by last working day) and the headcount at month end.`}
            filters={<ReportFilters><SelectFilter name="year" label="Year" value={String(year)} options={years.map((y) => ({ value: String(y), label: String(y) }))} /></ReportFilters>}
            note={t.unknownExit > 0 ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{t.unknownExit} {t.unknownExit > 1 ? "people" : "person"} left without a recorded last working day: not counted as leavers.</p> : null}
            columns={[{ key: "month", label: "Month" }, { key: "joiners", label: "Joined", kind: "number" }, { key: "leavers", label: "Left", kind: "number" }, { key: "headcountAtEnd", label: "Headcount at month end", kind: "number" }]}
            rows={t.rows.map((r) => ({ ...r }))}
            totals={{ month: "Year", joiners: t.rows.reduce((s, r) => s + r.joiners, 0), leavers: t.rows.reduce((s, r) => s + r.leavers, 0) }}
            currency=""
            csvName={`joiners-and-leavers-${year}`}
        />
    )
}
