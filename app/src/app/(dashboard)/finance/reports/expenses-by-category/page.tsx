import { getTenantId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { isYmd } from "@/lib/ageing"
import { roundMoney } from "@/lib/gst-engine"
import { expensesByCategory } from "@/lib/report-accounts"
import { ReportShell } from "@/components/reports/report-shell"
import { DateFilter, ReportFilters } from "@/components/reports/report-filters"

export const metadata = { title: "Expenses by category | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** Approved and paid expenses per category for a period */
export default async function ExpensesByCategoryPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
    const tenantId = await getTenantId("finance")
    const sp = await searchParams
    const { today } = await businessToday(tenantId)
    const to = isYmd(sp.to) ? sp.to : today
    const from = isYmd(sp.from) && sp.from <= to ? sp.from : `${to.slice(0, 8)}01`
    const { rows, base, converted, unconverted } = await expensesByCategory(tenantId, from, to)
    const sum = (k: "amount" | "tax" | "total") => roundMoney(rows.reduce((s, r) => s + r[k], 0))
    const notes = [converted > 0 && `${converted} expense${converted > 1 ? "s" : ""} in another currency converted at today's rate.`, unconverted > 0 && `${unconverted} left out: no exchange rate was found.`].filter(Boolean)
    return (
        <ReportShell
            title="Expenses by category"
            description={`Approved and paid expenses from ${from} to ${to}, in ${base}.`}
            filters={<ReportFilters><DateFilter name="from" label="From" value={from} /><DateFilter name="to" label="To" value={to} /></ReportFilters>}
            note={notes.length ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{notes.join(" ")}</p> : null}
            columns={[{ key: "category", label: "Category" }, { key: "count", label: "Expenses", kind: "number" }, { key: "amount", label: "Before tax", kind: "money" }, { key: "tax", label: "Tax", kind: "money" }, { key: "total", label: "Total", kind: "money" }]}
            rows={rows.map((r) => ({ ...r }))}
            totals={{ category: "Total", count: rows.reduce((s, r) => s + r.count, 0), amount: sum("amount"), tax: sum("tax"), total: sum("total") }}
            currency={base}
            csvName={`expenses-by-category-${from}-to-${to}`}
            empty="No approved or paid expenses in this period."
        />
    )
}
