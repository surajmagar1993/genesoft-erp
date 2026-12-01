import { roundMoney } from "@/lib/gst-engine"
import { getTenantId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { ageingBuckets, bucketIndex, isYmd, parseAgeingStep } from "@/lib/ageing"
import { ageingByCustomer, openInvoicesAsOf } from "@/lib/report-receivables"
import { ReportShell, type ReportColumn } from "@/components/reports/report-shell"
import { DateFilter, ReportFilters, SelectFilter } from "@/components/reports/report-filters"

export const dynamic = "force-dynamic"

type Search = Promise<{ asOf?: string; step?: string; view?: string }>

/** AR ageing: what customers owe as of a day, by days past the due date (summary by customer, or each invoice) */
export default async function ReceivablesAgeingPage({ searchParams }: { searchParams: Search }) {
    const tenantId = await getTenantId("finance")
    const sp = await searchParams
    const { today } = await businessToday(tenantId)
    const asOf = isYmd(sp.asOf) ? sp.asOf : today
    const step = parseAgeingStep(sp.step)
    const view = sp.view === "details" ? "details" : "summary"
    const { rows, base, unconverted } = await openInvoicesAsOf(tenantId, asOf)
    const labels = ageingBuckets(step)

    const filters = (
        <ReportFilters>
            <DateFilter name="asOf" label="As of" value={asOf} />
            <SelectFilter name="step" label="Ageing steps" value={String(step)} options={[{ value: "15", label: "15 days" }, { value: "30", label: "30 days" }]} />
            <SelectFilter name="view" label="Show" value={view} options={[{ value: "summary", label: "By customer" }, { value: "details", label: "Each invoice" }]} />
        </ReportFilters>
    )
    const note = unconverted > 0 ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{unconverted} foreign-currency invoice{unconverted > 1 ? "s were" : " was"} left out: no exchange rate was found.</p> : null
    const common = { description: `What customers owed on ${asOf}, by days past the due date, in ${base}. Issued invoices only, after payments.`, filters, note, currency: base }

    if (view === "summary") {
        const a = ageingByCustomer(rows, step)
        const columns: ReportColumn[] = [{ key: "customer", label: "Customer" }, ...labels.map((l, i) => ({ key: `b${i}`, label: l, kind: "money" as const })), { key: "total", label: "Total", kind: "money" }]
        return (
            <ReportShell
                {...common}
                title="Receivables ageing"
                columns={columns}
                rows={a.rows.map((r) => ({ customer: r.customer, ...Object.fromEntries(r.buckets.map((v, i) => [`b${i}`, v])), total: r.total }))}
                totals={{ customer: "Total", ...Object.fromEntries(a.totals.map((v, i) => [`b${i}`, v])), total: a.total }}
                csvName={`receivables-ageing-${asOf}`}
                empty="No customer owed anything on this day."
            />
        )
    }
    const columns: ReportColumn[] = [
        { key: "date", label: "Date" }, { key: "number", label: "Invoice" }, { key: "customer", label: "Customer" }, { key: "due", label: "Due" },
        { key: "days", label: "Days overdue", kind: "number" }, { key: "bucket", label: "Column" }, { key: "balance", label: "Balance due", kind: "money" },
    ]
    const total = rows.reduce((s, r) => s + r.balance, 0)
    return (
            <ReportShell
                {...common}
                title="Receivables ageing: each invoice"
                columns={columns}
                rows={rows.map((r) => ({ date: r.date, number: r.number, customer: r.customer, due: r.due, days: Math.max(0, r.daysPastDue), bucket: labels[bucketIndex(r.daysPastDue, step)], balance: r.balance }))}
                totals={{ date: "Total", balance: roundMoney(total) }}
                csvName={`receivables-ageing-invoices-${asOf}`}
                empty="No customer owed anything on this day."
            />
    )
}
