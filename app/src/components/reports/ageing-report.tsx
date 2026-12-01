import { roundMoney } from "@/lib/gst-engine"
import { ageingBuckets, bucketIndex, type AgeingStep } from "@/lib/ageing"
import { ageingByParty, type OpenDocument } from "@/lib/report-receivables"
import { ReportShell, type ReportColumn } from "@/components/reports/report-shell"
import { DateFilter, ReportFilters, SelectFilter } from "@/components/reports/report-filters"

/** The ageing report for receivables (invoices) or payables (bills): by party, or each document */
export function AgeingReport({ kind, asOf, step, view, data }: {
    kind: "receivables" | "payables"
    asOf: string
    step: AgeingStep
    view: "summary" | "details"
    data: { rows: OpenDocument[]; base: string; unconverted: number }
}) {
    const ar = kind === "receivables"
    const words = ar
        ? { title: "Receivables ageing", party: "Customer", doc: "Invoice", docs: "invoice", who: "customers owed", none: "No customer owed anything on this day." }
        : { title: "Payables ageing", party: "Vendor", doc: "Bill", docs: "bill", who: "you owed suppliers", none: "You owed no supplier anything on this day." }
    const { rows, base, unconverted } = data
    const labels = ageingBuckets(step)
    const filters = (
        <ReportFilters>
            <DateFilter name="asOf" label="As of" value={asOf} />
            <SelectFilter name="step" label="Ageing steps" value={String(step)} options={[{ value: "15", label: "15 days" }, { value: "30", label: "30 days" }]} />
            <SelectFilter name="view" label="Show" value={view} options={[{ value: "summary", label: `By ${words.party.toLowerCase()}` }, { value: "details", label: `Each ${words.docs}` }]} />
        </ReportFilters>
    )
    const note = unconverted > 0 ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{unconverted} foreign-currency {words.docs}{unconverted > 1 ? "s were" : " was"} left out: no exchange rate was found.</p> : null
    const common = { description: `What ${words.who} on ${asOf}, by days past the due date, in ${base}. Issued ${words.docs}s only, after payments.`, filters, note, currency: base, empty: words.none }

    if (view === "summary") {
        const a = ageingByParty(rows, step)
        const columns: ReportColumn[] = [{ key: "party", label: words.party }, ...labels.map((l, i) => ({ key: `b${i}`, label: l, kind: "money" as const })), { key: "total", label: "Total", kind: "money" }]
        return (
            <ReportShell
                {...common}
                title={words.title}
                columns={columns}
                rows={a.rows.map((r) => ({ party: r.party, ...Object.fromEntries(r.buckets.map((v, i) => [`b${i}`, v])), total: r.total }))}
                totals={{ party: "Total", ...Object.fromEntries(a.totals.map((v, i) => [`b${i}`, v])), total: a.total }}
                csvName={`${kind}-ageing-${asOf}`}
            />
        )
    }
    const columns: ReportColumn[] = [
        { key: "date", label: "Date" }, { key: "number", label: words.doc }, { key: "party", label: words.party }, { key: "due", label: "Due" },
        { key: "days", label: "Days overdue", kind: "number" }, { key: "bucket", label: "Column" }, { key: "balance", label: "Balance due", kind: "money" },
    ]
    return (
        <ReportShell
            {...common}
            title={`${words.title}: each ${words.docs}`}
            columns={columns}
            rows={rows.map((r) => ({ date: r.date, number: r.number, party: r.party, due: r.due, days: Math.max(0, r.daysPastDue), bucket: labels[bucketIndex(r.daysPastDue, step)], balance: r.balance }))}
            totals={{ date: "Total", balance: roundMoney(rows.reduce((s, r) => s + r.balance, 0)) }}
            csvName={`${kind}-ageing-${words.docs}s-${asOf}`}
        />
    )
}
