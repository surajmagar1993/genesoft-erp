"use client"

import Link from "next/link"
import { useEffect, useState, useTransition } from "react"
import { FileQuestion, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { myLetterRequests, requestLetter, type LetterRequestRow } from "@/app/actions/hr/letter-requests"
import { LETTER_KINDS, REQUESTABLE_KINDS, type RequestableKind } from "@/lib/letters"
import { unwrap } from "@/lib/action-result"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const date = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso)) // same on server and browser
const STATUS = { PENDING: "Waiting for HR", ISSUED: "Issued", DECLINED: "Declined" } as const

/** My Space: ask HR for a letter, and see what happened to earlier requests */
export function LetterRequestCard() {
    const [rows, setRows] = useState<LetterRequestRow[] | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [kind, setKind] = useState<RequestableKind>("ADDRESS_PROOF")
    const [purpose, setPurpose] = useState("")
    const [busy, start] = useTransition()

    const reload = () => myLetterRequests().then((r) => { setRows(unwrap(r)); setLoadError(false) }).catch(() => setLoadError(true))
    useEffect(() => {
        let live = true
        myLetterRequests().then((r) => { if (live) setRows(unwrap(r)) }).catch(() => { if (live) setLoadError(true) })
        return () => { live = false }
    }, [])

    const submit = () => start(async () => {
        try {
            unwrap(await requestLetter({ kind, purpose }))
            toast.success("Request sent to HR")
            setPurpose("")
            await reload()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The request couldn't be sent")
        }
    })

    return (
        <section aria-labelledby="letter-req" className="space-y-3 rounded-lg border bg-card p-4">
            <h2 id="letter-req" className="flex items-center gap-2 text-sm font-semibold"><FileQuestion className="h-4 w-4" aria-hidden="true" /> Request a letter</h2>
            <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
                <div className="grid gap-1.5">
                    <Label htmlFor="lr-kind">Letter</Label>
                    <select id="lr-kind" className="h-9 rounded-md border bg-background px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value as RequestableKind)}>
                        {REQUESTABLE_KINDS.map((k) => <option key={k} value={k}>{LETTER_KINDS[k]}</option>)}
                    </select>
                </div>
                <div className="grid min-w-56 flex-1 gap-1.5">
                    <Label htmlFor="lr-purpose">What it&apos;s for</Label>
                    <Input id="lr-purpose" value={purpose} maxLength={300} required onChange={(e) => setPurpose(e.target.value)} placeholder="Enter what the letter is for" />
                </div>
                <Button type="submit" size="sm" disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Send request</Button>
            </form>
            {loadError ? (
                <p className="text-sm text-muted-foreground">Your requests couldn&apos;t be loaded. <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setLoadError(false); reload() }}>Try again</button></p>
            ) : rows && rows.length > 0 && (
                <ul className="divide-y border-t">
                    {rows.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                            <span className="min-w-0 flex-1"><span className="font-medium">{r.kindLabel}</span> <span className="text-muted-foreground">· {r.purpose}</span></span>
                            <span className="text-xs text-muted-foreground tabular-nums">{date(r.requestedAt)}</span>
                            {r.status === "ISSUED" && r.letterId ? (
                                <Link href={`/hr/portal/letters/${r.letterId}`} className="text-xs font-medium text-primary underline-offset-4 hover:underline">Issued: open</Link>
                            ) : (
                                <span className={`text-xs ${r.status === "DECLINED" ? "text-destructive" : "text-muted-foreground"}`}>{STATUS[r.status]}</span>
                            )}
                            {r.status === "DECLINED" && r.declineReason && <span className="w-full text-xs text-muted-foreground">{r.declineReason}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
