import { getTenantId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { isYmd } from "@/lib/ageing"
import { roundMoney } from "@/lib/gst-engine"
import { customerBalances } from "@/lib/report-customer-balances"
import { ReportShell } from "@/components/reports/report-shell"
import { DateFilter, ReportFilters } from "@/components/reports/report-filters"

export const metadata = { title: "Customer balances | Genesoft ERP" }

export const dynamic = "force-dynamic"

type Search = Promise<{ from?: string; to?: string }>

/** Per customer for a period: invoiced, received, credited, and what was still due at the end */
export default async function CustomerBalancesPage({ searchParams }: { searchParams: Search }) {
    const tenantId = await getTenantId("finance")
    const sp = await searchParams
    const { today } = await businessToday(tenantId)
    const to = isYmd(sp.to) ? sp.to : today
    const from = isYmd(sp.from) && sp.from <= to ? sp.from : `${to.slice(0, 8)}01`
    const { rows, base, unconverted } = await customerBalances(tenantId, from, to)
    const sum = (k: "invoiced" | "received" | "credited" | "balanceDue") => roundMoney(rows.reduce((s, r) => s + r[k], 0))
    return (
        <ReportShell
            title="Customer balances"
            description={`From ${from} to ${to}, in ${base}. Balance due is what was still unpaid on ${to}.`}
            filters={
                <ReportFilters>
                    <DateFilter name="from" label="From" value={from} />
                    <DateFilter name="to" label="To" value={to} />
                </ReportFilters>
            }
            note={unconverted > 0 ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{unconverted} foreign-currency document{unconverted > 1 ? "s were" : " was"} left out: no exchange rate was found.</p> : null}
            columns={[
                { key: "customer", label: "Customer" },
                { key: "invoiced", label: "Invoiced", kind: "money" },
                { key: "received", label: "Received", kind: "money" },
                { key: "credited", label: "Credit notes", kind: "money" },
                { key: "balanceDue", label: "Balance due", kind: "money" },
            ]}
            rows={rows.map((r) => ({ customer: r.customer, invoiced: r.invoiced, received: r.received, credited: r.credited, balanceDue: r.balanceDue }))}
            totals={{ customer: "Total", invoiced: sum("invoiced"), received: sum("received"), credited: sum("credited"), balanceDue: sum("balanceDue") }}
            currency={base}
            csvName={`customer-balances-${from}-to-${to}`}
            empty="No customer activity or balance in this period."
        />
    )
}
