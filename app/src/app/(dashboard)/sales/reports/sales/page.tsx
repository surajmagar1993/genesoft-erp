import { getTenantId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { isYmd } from "@/lib/ageing"
import { roundMoney } from "@/lib/gst-engine"
import { groupSales, salesForPeriod } from "@/lib/report-sales"
import { ReportShell, type ReportColumn } from "@/components/reports/report-shell"
import { DateFilter, ReportFilters, SelectFilter } from "@/components/reports/report-filters"

export const metadata = { title: "Sales report | Genesoft ERP" }

export const dynamic = "force-dynamic"

const GROUPS = { customer: "Customer", item: "Item", salesperson: "Salesperson" } as const
type By = keyof typeof GROUPS

/** Sales by customer, item or salesperson for a period: before tax, after discounts, less returns (credit notes) */
export default async function SalesReportPage({ searchParams }: { searchParams: Promise<{ by?: string; from?: string; to?: string }> }) {
    const tenantId = await getTenantId("sales")
    const sp = await searchParams
    const by: By = sp.by === "item" || sp.by === "salesperson" ? sp.by : "customer"
    const { today } = await businessToday(tenantId)
    const to = isYmd(sp.to) ? sp.to : today
    const wanted = isYmd(sp.from) && sp.from <= to ? sp.from : `${to.slice(0, 8)}01`
    // At most 3 years in one view (every line is read)
    const earliest = `${Number(to.slice(0, 4)) - 3}${to.slice(4)}`
    const from = wanted < earliest ? earliest : wanted
    const data = await salesForPeriod(tenantId, from, to)
    const rows = groupSales(data, by)
    const label = GROUPS[by]
    const columns: ReportColumn[] = [
        { key: "name", label },
        ...(by === "item"
            ? [{ key: "qty", label: "Qty sold", kind: "number" as const }, { key: "sales", label: "Sales", kind: "money" as const }, { key: "returnsQty", label: "Qty returned", kind: "number" as const }]
            : [{ key: "count", label: "Invoices", kind: "number" as const }, { key: "sales", label: "Sales", kind: "money" as const }]),
        { key: "returns", label: "Returns", kind: "money" },
        { key: "net", label: "Net sales", kind: "money" },
    ]
    const sum = (k: "sales" | "returns" | "net") => roundMoney(rows.reduce((s, r) => s + r[k], 0))
    return (
        <ReportShell
            title={`Sales by ${label.toLowerCase()}`}
            description={`From ${from} to ${to}, in ${data.base}. Issued tax invoices before tax and after discounts; credit notes as returns.`}
            filters={
                <ReportFilters>
                    <SelectFilter name="by" label="Group by" value={by} options={Object.entries(GROUPS).map(([value, l]) => ({ value, label: l }))} />
                    <DateFilter name="from" label="From" value={from} />
                    <DateFilter name="to" label="To" value={to} />
                </ReportFilters>
            }
            note={wanted < earliest ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">Shown from {from}: a report covers at most 3 years.</p> : data.unconverted > 0 ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{data.unconverted} foreign-currency document{data.unconverted > 1 ? "s were" : " was"} left out: no exchange rate was found.</p> : null}
            columns={columns}
            rows={rows.map((r) => ({ name: r.name, count: r.count, qty: r.qty, sales: r.sales, returnsQty: r.returnsQty, returns: r.returns, net: r.net }))}
            totals={{ name: "Total", count: rows.reduce((s, r) => s + r.count, 0), qty: roundMoney(rows.reduce((s, r) => s + r.qty, 0)), returnsQty: roundMoney(rows.reduce((s, r) => s + r.returnsQty, 0)), sales: sum("sales"), returns: sum("returns"), net: sum("net") }}
            currency={data.base}
            csvName={`sales-by-${by}-${from}-to-${to}`}
            empty="No sales in this period."
        />
    )
}
