"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { ShieldCheck } from "lucide-react"
import { getApprovalStatus } from "@/app/actions/approvals"
import type { ApprovalStatus } from "@/lib/approvals"
import { unwrap } from "@/lib/action-result"

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso))
const STATE: Record<string, string> = { PENDING: "Waiting for approval", APPROVED: "Approved", REJECTED: "Rejected" }

/** A document's approval (if it has one): who it waits for, and every decision so far */
export function ApprovalCard({ docType, docId }: { docType: "EXPENSE" | "BILL" | "PURCHASE_ORDER" | "TIMESHEET"; docId: string }) {
    const [s, setS] = useState<ApprovalStatus | null | undefined>(undefined)
    useEffect(() => {
        let live = true
        getApprovalStatus(docType, docId).then((r) => { if (live) setS(unwrap(r)) }).catch(() => { if (live) setS(null) })
        return () => { live = false }
    }, [docType, docId])
    if (!s) return null
    return (
        <section aria-labelledby={`appr-${docId}`} className={`space-y-2 rounded-lg border p-4 text-sm ${s.status === "PENDING" ? "border-primary/30 bg-primary/5" : "bg-card"}`}>
            <h2 id={`appr-${docId}`} className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4" aria-hidden="true" /> {STATE[s.status] ?? s.status}</h2>
            {s.status === "PENDING" && <p>Level {s.level} of {s.levels}: waiting for {s.waitingFor}. <Link href="/approvals" className="text-primary underline underline-offset-4">Approvals</Link></p>}
            {s.status === "REJECTED" && s.rejectReason && <p>Reason: {s.rejectReason}</p>}
            {s.history.length > 0 && (
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                    {s.history.map((h, i) => <li key={i}>Level {h.level}: {h.action === "APPROVED" ? "approved" : "rejected"} by {h.by ?? "a member"}, {when(h.at)}{h.note ? ` · ${h.note}` : ""}</li>)}
                </ul>
            )}
        </section>
    )
}
