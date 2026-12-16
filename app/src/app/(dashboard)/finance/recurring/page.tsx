import Link from "next/link"
import { Plus } from "lucide-react"
import { listRecurringPurchases } from "@/app/actions/finance/recurring-purchases"
import { Button } from "@/components/ui/button"
import { RequireRole } from "@/components/auth/role-context"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatCurrency } from "@/lib/utils"
import { formatDocDate } from "../../sales/invoices/invoice-status"
import { ScheduleActions } from "./schedule-actions"

export const dynamic = "force-dynamic"
export const metadata = { title: "Recurring bills and expenses | Genesoft ERP" }

const STATUS: Record<string, string> = { ACTIVE: "Active", PAUSED: "Paused", STOPPED: "Stopped" }

/** Rent, subscriptions, utilities: a draft bill or expense on each run day, for someone to check */
export default async function RecurringPurchasesPage() {
    const res = await listRecurringPurchases()
    return (
        <div className="mx-auto max-w-5xl space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <h1 className="text-xl font-semibold">Recurring bills and expenses</h1>
                    <p className="text-sm text-muted-foreground">On each run day a draft is made for you to check (amounts can change); nothing goes into the books until you open the bill or approve the expense.</p>
                </div>
                <RequireRole min="USER"><Button asChild size="sm"><Link href="/finance/recurring/new"><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> New schedule</Link></Button></RequireRole>
            </div>
            {!res.success ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res.error}</p>
            ) : res.data.length === 0 ? (
                <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No schedules yet.</p>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader><TableRow><TableHead>Schedule</TableHead><TableHead>Repeats</TableHead><TableHead>Next draft</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
                        <TableBody>
                            {res.data.map((r) => (
                                <TableRow key={r.id}>
                                    <TableCell className="whitespace-normal">
                                        <Link href={`/finance/recurring/${r.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{r.name}</Link>
                                        <span className="block text-xs text-muted-foreground">{r.kind === "BILL" ? "Bill" : "Expense"}{r.vendor ? ` · ${r.vendor}` : ""}</span>
                                        {r.drafts.length > 0 && (
                                            <span className="block text-xs text-muted-foreground">Last drafts: {r.drafts.map((d, i) => (
                                                <span key={d.id}>{i > 0 && ", "}<Link href={d.kind === "BILL" ? `/finance/bills/${d.id}` : "/finance/expenses"} className="underline underline-offset-4">{formatDocDate(d.date)}</Link></span>
                                            ))}</span>
                                        )}
                                    </TableCell>
                                    <TableCell>{r.frequencyLabel}{r.endDate ? <span className="block text-xs text-muted-foreground">until {formatDocDate(r.endDate)}</span> : null}</TableCell>
                                    <TableCell className="tabular-nums">{r.status === "STOPPED" ? "—" : formatDocDate(r.nextRunDate)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{formatCurrency(r.amount, r.currency)}</TableCell>
                                    <TableCell>{STATUS[r.status] ?? r.status}</TableCell>
                                    <TableCell><ScheduleActions id={r.id} name={r.name} status={r.status} /></TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
