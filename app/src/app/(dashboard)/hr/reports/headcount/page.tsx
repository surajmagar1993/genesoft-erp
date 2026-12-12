import { getTenantManagerId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { isYmd } from "@/lib/ageing"
import { headcount } from "@/lib/report-hr"
import { ReportShell } from "@/components/reports/report-shell"
import { DateFilter, ReportFilters, SelectFilter } from "@/components/reports/report-filters"

export const metadata = { title: "Headcount | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function HeadcountPage({ searchParams }: { searchParams: Promise<{ asOf?: string; by?: string }> }) {
    const tenantId = await getTenantManagerId("hr")
    const sp = await searchParams
    const asOf = isYmd(sp.asOf) ? sp.asOf : (await businessToday(tenantId)).today
    const by = sp.by === "designation" ? "designation" : "department"
    const h = await headcount(tenantId, asOf)
    const rows = by === "designation" ? h.byDesignation : h.byDepartment
    return (
        <ReportShell
            title="Headcount"
            description={`People employed on ${asOf}, by ${by}.`}
            filters={<ReportFilters><DateFilter name="asOf" label="As of" value={asOf} /><SelectFilter name="by" label="Group by" value={by} options={[{ value: "department", label: "Department" }, { value: "designation", label: "Designation" }]} /></ReportFilters>}
            note={h.unknownExit > 0 ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{h.unknownExit} {h.unknownExit > 1 ? "people" : "person"} who left before last working days were recorded {h.unknownExit > 1 ? "are" : "is"} not counted.</p> : null}
            columns={[{ key: "name", label: by === "designation" ? "Designation" : "Department" }, { key: "count", label: "People", kind: "number" }]}
            rows={rows.map((r) => ({ ...r }))}
            totals={{ name: "Total", count: h.total }}
            currency=""
            csvName={`headcount-by-${by}-${asOf}`}
            empty="Nobody was employed on this day."
        />
    )
}
