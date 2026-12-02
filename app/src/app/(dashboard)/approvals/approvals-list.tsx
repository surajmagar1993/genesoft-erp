"use client"

import Link from "next/link"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Check, X } from "lucide-react"
import { toast } from "sonner"
import { decideApproval, type MyApprovalRow } from "@/app/actions/approvals"
import { unwrap } from "@/lib/action-result"
import { formatCurrency } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const date = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso))

export function ApprovalsList({ rows }: { rows: MyApprovalRow[] }) {
    const router = useRouter()
    const [open, setOpen] = useState<{ id: string; action: "APPROVED" | "REJECTED"; note: string } | null>(null)
    const [busy, start] = useTransition()
    if (!rows.length) return <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Nothing is waiting for you.</p>

    const decide = (id: string, action: "APPROVED" | "REJECTED", note: string) => start(async () => {
        try {
            const { status } = unwrap(await decideApproval(id, action, note))
            toast.success(action === "REJECTED" ? "Rejected" : status === "APPROVED" ? "Approved: it moves on now" : "Approved: it goes to the next level")
            setOpen(null)
            router.refresh()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "That didn't go through")
        }
    })

    return (
        <ul className="space-y-3">
            {rows.map((r) => {
                const needsNote = open?.id === r.id && (open.action === "REJECTED" || r.ownOnlyApprover)
                return (
                    <li key={r.id} className="space-y-2 rounded-lg border bg-card p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                                <Link href={r.link} className="font-medium text-primary underline-offset-4 hover:underline">{r.title}</Link>
                                <p className="text-sm text-muted-foreground">{r.party ? `${r.party} · ` : ""}{r.docType !== "TIMESHEET" && <><span className="font-medium text-foreground tabular-nums">{r.amount === null || !r.currency ? "Amount not known (no exchange rate)" : formatCurrency(r.amount, r.currency)}</span> · </>}level {r.level} of {r.levels}</p>
                                <p className="text-xs text-muted-foreground">{r.submittedBy ? `From ${r.submittedBy}, ` : ""}{date(r.submittedAt)}{r.ownOnlyApprover ? " · your own: you're the only approver, so add a note" : ""}</p>
                            </div>
                            {open?.id !== r.id && (
                                <div className="flex flex-wrap gap-2">
                                    <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen({ id: r.id, action: "REJECTED", note: "" })}><X className="mr-1.5 h-4 w-4" aria-hidden="true" /> Reject</Button>
                                    <Button size="sm" disabled={busy} onClick={() => (r.ownOnlyApprover ? setOpen({ id: r.id, action: "APPROVED", note: "" }) : decide(r.id, "APPROVED", ""))}><Check className="mr-1.5 h-4 w-4" aria-hidden="true" /> Approve</Button>
                                </div>
                            )}
                        </div>
                        {needsNote && open && (
                            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); decide(r.id, open.action, open.note) }}>
                                <div className="grid min-w-64 flex-1 gap-1">
                                    <Label htmlFor={`note-${r.id}`}>{open.action === "REJECTED" ? "Why it's rejected" : "Why you're approving your own"}</Label>
                                    <Input id={`note-${r.id}`} autoFocus required maxLength={500} value={open.note} onChange={(e) => setOpen({ ...open, note: e.target.value })} placeholder={open.action === "REJECTED" ? "Enter the reason the submitter will see" : "Enter a note for the record"} />
                                </div>
                                <Button type="submit" size="sm" disabled={busy}>{open.action === "REJECTED" ? "Reject" : "Approve"}</Button>
                                <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
                            </form>
                        )}
                    </li>
                )
            })}
        </ul>
    )
}
