import { getTenantId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { isYmd, parseAgeingStep } from "@/lib/ageing"
import { openInvoicesAsOf } from "@/lib/report-receivables"
import { AgeingReport } from "@/components/reports/ageing-report"

export const metadata = { title: "Receivables ageing | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** AR ageing: what customers owe as of a day, by days past the due date */
export default async function ReceivablesAgeingPage({ searchParams }: { searchParams: Promise<{ asOf?: string; step?: string; view?: string }> }) {
    const tenantId = await getTenantId("finance")
    const sp = await searchParams
    const asOf = isYmd(sp.asOf) ? sp.asOf : (await businessToday(tenantId)).today
    return <AgeingReport kind="receivables" asOf={asOf} step={parseAgeingStep(sp.step)} view={sp.view === "details" ? "details" : "summary"} data={await openInvoicesAsOf(tenantId, asOf)} />
}
