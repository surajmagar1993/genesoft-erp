import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { daysBetween, isYmd } from "@/lib/ageing"
import { roundMoney } from "@/lib/gst-engine"
import { dayBook } from "@/lib/report-accounts"
import { ReportShell } from "@/components/reports/report-shell"
import { DateFilter, ReportFilters } from "@/components/reports/report-filters"

export const metadata = { title: "Day book | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** Every posted journal line for a day (or up to about three months), with debits and credits */
export default async function DayBookPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
    const tenantId = await getTenantId("finance")
    const sp = await searchParams
    const [{ today }, tenant] = await Promise.all([businessToday(tenantId), prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } })])
    const to = isYmd(sp.to) ? sp.to : today
    const wanted = isYmd(sp.from) && sp.from <= to ? sp.from : to
    // Every line is listed: at most 92 days (counting both ends) in one view
    const from = daysBetween(wanted, to) >= 92 ? new Date(Date.parse(`${to}T00:00:00Z`) - 91 * 86_400_000).toISOString().slice(0, 10) : wanted
    const { lines, converted, unconverted } = await dayBook(tenantId, from, to)
    const currency = tenant?.currencyCode ?? ""
    const notes = [
        from !== wanted && `Shown from ${from}: the day book covers at most 92 days.`,
        converted > 0 && `${converted} expense journal${converted > 1 ? "s" : ""} in another currency converted at today's rate.`,
        unconverted > 0 && `${unconverted} left out: no exchange rate was found.`,
    ].filter(Boolean)
    return (
        <ReportShell
            title="Day book"
            description={from === to ? `Every posted journal line on ${to}, in ${currency}.` : `Every posted journal line from ${from} to ${to}, in ${currency}.`}
            filters={<ReportFilters><DateFilter name="from" label="From" value={from} /><DateFilter name="to" label="To" value={to} /></ReportFilters>}
            note={notes.length ? <p role="status" className="text-sm text-amber-800 dark:text-amber-300">{notes.join(" ")}</p> : null}
            columns={[
                { key: "date", label: "Date" }, { key: "entry", label: "Entry" }, { key: "source", label: "From" }, { key: "reference", label: "Reference" },
                { key: "narration", label: "Narration" }, { key: "account", label: "Account" }, { key: "debit", label: "Debit", kind: "money" }, { key: "credit", label: "Credit", kind: "money" },
            ]}
            rows={lines.map((l) => ({ ...l, debit: l.debit || null, credit: l.credit || null }))}
            totals={{ date: "Total", debit: roundMoney(lines.reduce((s, l) => s + l.debit, 0)), credit: roundMoney(lines.reduce((s, l) => s + l.credit, 0)) }}
            currency={currency}
            csvName={`day-book-${from}-to-${to}`}
            empty="Nothing was posted in this period."
        />
    )
}
