import { getPeriodLock } from "@/app/actions/finance/period-lock"
import { LockForm } from "./lock-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Lock period | Genesoft ERP" }

const date = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`))

/** Transaction locking: nothing dated on or before the lock date can be changed */
export default async function LockPage() {
    const res = await getPeriodLock()
    if (!res.success) return <p className="mx-auto max-w-3xl rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res.error}</p>
    const v = res.data
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Lock period</h1>
                <p className="text-sm text-muted-foreground">Once your books are closed (for example after filing a return), lock them: invoices, credit notes, payments, bills, expenses, journals, payroll and opening balances dated on or before the lock date can&apos;t be created, edited, deleted or voided, and their journals stay as they are.</p>
            </div>
            <section aria-labelledby="lock-now" className="space-y-3 rounded-lg border bg-card p-4">
                <h2 id="lock-now" className="text-sm font-semibold">{v.lockDate ? <>Locked up to <span className="tabular-nums">{date(v.lockDate)}</span></> : "Not locked"}</h2>
                {v.canChange ? <LockForm lockDate={v.lockDate} today={v.today} /> : <p className="text-sm text-muted-foreground">Only admins change the lock date.</p>}
            </section>
            {v.history.length > 0 && (
                <section aria-labelledby="lock-history" className="space-y-2 rounded-lg border bg-card p-4">
                    <h2 id="lock-history" className="text-sm font-semibold">Changes</h2>
                    <ul className="divide-y text-sm">
                        {v.history.map((h, i) => (
                            <li key={i} className="py-2">
                                <span className="tabular-nums">{h.at}</span>{h.by ? ` · ${h.by}` : ""}: {h.to ? `locked up to ${date(h.to)}` : "lock removed"}{h.from ? ` (was ${date(h.from)})` : ""}
                                {h.reason && <span className="block text-muted-foreground">Reason: {h.reason}</span>}
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    )
}
