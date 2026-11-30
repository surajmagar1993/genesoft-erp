"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { cancelCompOff, requestCompOff } from "@/app/actions/hr/comp-off"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"
import { formatDocDate } from "../../sales/invoices/invoice-status"

const LABEL: Record<string, string> = { PENDING: "Waiting", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled" }

/** Ask for comp-off for a weekend or holiday worked, and see earlier requests */
export function CompOffCard({ employeeId, requests, onChanged }: { employeeId: string; requests: { id: string; workedOn: string; days: number; reason: string; status: string }[]; onChanged: () => Promise<void> }) {
    const [pending, start] = useTransition()
    const empty = { workedOn: "", halfDay: false, reason: "" }
    const [f, setF] = useState(empty)
    return (
        <section aria-labelledby="co-h" className="space-y-3 rounded-lg border bg-card p-4">
            <div>
                <h3 id="co-h" className="text-base font-semibold">Comp-off</h3>
                <p className="text-xs text-muted-foreground">Worked on a weekend or holiday? Ask for the day back; once approved it is added to your leave.</p>
            </div>
            <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                    e.preventDefault()
                    start(async () => {
                        try {
                            unwrap(await requestCompOff({ employeeId, ...f }))
                            toast.success("Comp-off request sent")
                            setF(empty)
                            await onChanged()
                        } catch (err) {
                            toast.error(errorMessage(err))
                        }
                    })
                }}
            >
                <div className="space-y-1">
                    <Label htmlFor="co-date" className="text-xs">Day worked</Label>
                    <Input id="co-date" type="date" required value={f.workedOn} onChange={(e) => setF({ ...f, workedOn: e.target.value })} className="h-9 w-40 text-xs" />
                </div>
                <div className="min-w-48 flex-1 space-y-1">
                    <Label htmlFor="co-reason" className="text-xs">What you worked on</Label>
                    <Input id="co-reason" required maxLength={200} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} className="h-9 text-xs" placeholder="Briefly, what the work was" />
                </div>
                <label className="flex h-9 items-center gap-2 text-xs">
                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={f.halfDay} onChange={(e) => setF({ ...f, halfDay: e.target.checked })} />
                    Half day
                </label>
                <Button type="submit" size="sm" disabled={pending}>Ask for comp-off</Button>
            </form>
            {requests.length > 0 && (
                <ul className="divide-y text-sm">
                    {requests.map((r) => (
                        <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2">
                            <span>{formatDocDate(r.workedOn)} · {r.days} day{r.days === 1 ? "" : "s"} · <span className="text-muted-foreground">{r.reason}</span></span>
                            <span className="flex items-center gap-2">
                                <span className={r.status === "APPROVED" ? "text-emerald-700 dark:text-emerald-400" : r.status === "PENDING" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>{LABEL[r.status] ?? r.status}</span>
                                {r.status === "PENDING" && (
                                    <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={pending} aria-label={`Cancel the comp-off request for ${formatDocDate(r.workedOn)}`} onClick={() => start(async () => {
                                        try {
                                            unwrap(await cancelCompOff(r.id))
                                            toast.success("Request cancelled")
                                            await onChanged()
                                        } catch (err) {
                                            toast.error(errorMessage(err))
                                        }
                                    })}>Cancel</Button>
                                )}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
