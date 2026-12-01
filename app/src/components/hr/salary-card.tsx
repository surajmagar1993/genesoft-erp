"use client"

import Link from "next/link"
import { useEffect, useState, useTransition } from "react"
import { Wallet, Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteSalaryRevision, listSalaryRevisions, reviseSalary, type SalaryRevisionRow } from "@/app/actions/hr/salary"
import { unwrap } from "@/lib/action-result"
import { formatCurrency } from "@/lib/utils"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const date = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`))

/** Salary history and "Revise salary" (Full HR). Payroll pays each month at the salary in force on its last day. */
export function SalaryCard({ employeeId, revisionLetterTemplateId }: { employeeId: string; revisionLetterTemplateId: string | null }) {
    const [data, setData] = useState<{ currency: string; today: string; rows: SalaryRevisionRow[] } | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [open, setOpen] = useState(false)
    const [form, setForm] = useState({ effectiveDate: "", amount: "", reason: "" })
    const [justRevised, setJustRevised] = useState(false)
    const [busy, start] = useTransition()

    const reload = () => listSalaryRevisions(employeeId).then((r) => { setData(unwrap(r)); setLoadError(false) }).catch(() => setLoadError(true))
    useEffect(() => {
        let live = true
        listSalaryRevisions(employeeId).then((r) => { if (live) setData(unwrap(r)) }).catch(() => { if (live) setLoadError(true) })
        return () => { live = false }
    }, [employeeId])

    const money = (v: number) => (data ? formatCurrency(v, data.currency) : "")

    const save = () => start(async () => {
        try {
            unwrap(await reviseSalary({ employeeId, effectiveDate: form.effectiveDate, monthlySalary: Number(form.amount), reason: form.reason }))
            toast.success("Salary revised")
            setOpen(false)
            setForm({ effectiveDate: "", amount: "", reason: "" })
            setJustRevised(true)
            await reload()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The salary couldn't be revised")
        }
    })

    const remove = async (r: SalaryRevisionRow) => {
        if (!(await confirmAction({ title: "Delete this salary entry?", description: `The salary from ${date(r.effectiveDate)} will be removed. Pay runs already made keep their figures.`, confirmLabel: "Delete" }))) return
        start(async () => {
            try {
                unwrap(await deleteSalaryRevision(r.id))
                toast.success("Salary entry deleted")
                await reload()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The entry couldn't be deleted")
            }
        })
    }

    return (
        <section aria-labelledby="salary-heading" className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="salary-heading" className="flex items-center gap-2 text-sm font-semibold"><Wallet className="h-4 w-4" aria-hidden="true" /> Salary</h2>
                {data && !open && <Button size="sm" variant="outline" onClick={() => { setOpen(true); setForm((f) => ({ ...f, effectiveDate: f.effectiveDate || data.today })) }}>Revise salary</Button>}
            </div>
            <p className="text-xs text-muted-foreground">Monthly gross salary. Payroll pays each month at the salary in force on its last day; months already paid keep their pay.</p>

            {open && (
                <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save() }}>
                    <div className="grid gap-1.5">
                        <Label htmlFor="rev-date">Starts on</Label>
                        <Input id="rev-date" type="date" value={form.effectiveDate} onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })} required />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="rev-amount">New monthly gross salary ({data?.currency})</Label>
                        <Input id="rev-amount" type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="Enter the new salary" required />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="rev-reason">Reason (optional)</Label>
                        <Input id="rev-reason" value={form.reason} maxLength={300} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Enter the reason" />
                    </div>
                    <div className="flex flex-wrap gap-2 sm:col-span-3">
                        <Button type="submit" size="sm" disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Save revision</Button>
                        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
                    </div>
                </form>
            )}

            {justRevised && revisionLetterTemplateId && (
                <p role="status" className="rounded-md border bg-muted/40 p-2 text-sm">
                    Saved. <Link href={`/hr/employees/${employeeId}/letters/new?template=${revisionLetterTemplateId}`} className="font-medium text-primary underline-offset-4 hover:underline">Issue a salary revision letter</Link>
                </p>
            )}

            {loadError ? (
                <p className="text-sm text-muted-foreground">The salary history couldn&apos;t be loaded. <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setLoadError(false); reload() }}>Try again</button></p>
            ) : !data ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
            ) : data.rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No salary recorded yet. Revise the salary to set it.</p>
            ) : (
                <ul className="divide-y">
                    {data.rows.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                            <span className="w-28 tabular-nums">{date(r.effectiveDate)}</span>
                            <span className="font-medium tabular-nums">{money(r.monthlySalary)}</span>
                            {r.previousSalary !== null && <span className="text-xs text-muted-foreground tabular-nums">from {money(r.previousSalary)}</span>}
                            {r.inForce && <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">In force</span>}
                            {r.upcoming && <span className="rounded border px-1.5 py-0.5 text-xs">Upcoming</span>}
                            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{r.reason}</span>
                            {data.rows.length > 1 && (
                                <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busy} onClick={() => remove(r)} aria-label={`Delete the salary from ${date(r.effectiveDate)}`}>
                                    <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
