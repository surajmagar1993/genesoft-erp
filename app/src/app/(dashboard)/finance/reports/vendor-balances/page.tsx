import { getTenantId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { isYmd } from "@/lib/ageing"
import { roundMoney } from "@/lib/gst-engine"
import { vendorBalances } from "@/lib/report-customer-balances"
import { ReportShell } from "@/components/reports/report-shell"
import { DateFilter, ReportFilters } from "@/components/reports/report-filters"

export const metadata = { title: "Vendor balances | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** Per vendor for a period: billed, paid, credits from them, and what was still owed at the end */
export default async function VendorBalancesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
    const tenantId = await getTenantId("finance")
    const sp = await searchParams
    const { today } = await businessToday(tenantId)
    const to = isYmd(sp.to) ? sp.to : today
    const from = isYmd(sp.from) && sp.from <= to ? sp.from : `${to.slice(0, 8)}01`
    const { rows, base, unconverted } = await vendorBalances(tenantId, from, to)
    const sum = (k: "billed" | "paid" | "credited" | "balanceDue") => roundMoney(rows.reduce((s, r) => s + r[k], 0))
    return (
        <ReportShell
            title="Vendor balances"
            description={`From ${from} to ${to}, in ${base}. Balance due is what you still owed on ${to}.`}
            filters={<ReportFilters><DateFilter name="from" label="From" value={from} /><DateFilter name="to" label="To" value={to} /></ReportFilters>}
            note={unconverted > 0 ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{unconverted} foreign-currency document{unconverted > 1 ? "s were" : " was"} left out: no exchange rate was found.</p> : null}
            columns={[{ key: "vendor", label: "Vendor" }, { key: "billed", label: "Billed", kind: "money" }, { key: "paid", label: "Paid", kind: "money" }, { key: "credited", label: "Credits", kind: "money" }, { key: "balanceDue", label: "Balance due", kind: "money" }]}
            rows={rows.map((r) => ({ vendor: r.vendor, billed: r.billed, paid: r.paid, credited: r.credited, balanceDue: r.balanceDue }))}
            totals={{ vendor: "Total", billed: sum("billed"), paid: sum("paid"), credited: sum("credited"), balanceDue: sum("balanceDue") }}
            currency={base}
            csvName={`vendor-balances-${from}-to-${to}`}
            empty="No vendor activity or balance in this period."
        />
    )
}
