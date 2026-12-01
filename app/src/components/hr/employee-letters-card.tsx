"use client"

import Link from "next/link"
import { useEffect, useState, useTransition } from "react"
import { FileSignature, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteLetter, listLetters, type LetterRow, type LetterTo } from "@/app/actions/hr/letters"
import { unwrap } from "@/lib/action-result"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"

const date = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`))

/** Letters issued to an employee (or, for HR, a candidate). `employeeId`/`candidateId` + `manager` = HR view (issue, delete); none = My Space (own letters) */
export function EmployeeLettersCard({ employeeId, candidateId, manager = false, canIssue = true }: { employeeId?: string; candidateId?: string; manager?: boolean; canIssue?: boolean }) {
    const to: LetterTo | undefined = candidateId ? { kind: "candidate", id: candidateId } : employeeId ? { kind: "employee", id: employeeId } : undefined
    const issueHref = candidateId ? `/hr/recruitment/candidates/${candidateId}/letters/new` : `/hr/employees/${employeeId}/letters/new`
    const [rows, setRows] = useState<LetterRow[] | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [busy, start] = useTransition()
    const key = candidateId ?? employeeId ?? "own"
    const toKey = to ? `${to.kind}:${to.id}` : ""

    const reload = () => listLetters(to).then((res) => { setRows(unwrap(res)); setLoadError(false) }).catch(() => setLoadError(true))
    useEffect(() => {
        let live = true
        listLetters(to).then((res) => { if (live) setRows(unwrap(res)) }).catch(() => { if (live) setLoadError(true) })
        return () => { live = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `to` is rebuilt each render; toKey is its identity
    }, [toKey])

    const remove = async (row: LetterRow) => {
        if (!(await confirmAction({ title: "Delete this letter?", description: `${row.title} of ${date(row.letterDate)} will be removed from ${candidateId ? "this candidate's" : "the employee's"} letters.`, confirmLabel: "Delete" }))) return
        start(async () => {
            try {
                unwrap(await deleteLetter(row.id))
                toast.success("Letter deleted")
                await reload()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The letter couldn't be deleted")
            }
        })
    }

    return (
        <section aria-labelledby={`letters-${key}`} className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={`letters-${key}`} className="flex items-center gap-2 text-sm font-semibold"><FileSignature className="h-4 w-4" aria-hidden="true" /> {to ? "Letters" : "My letters"}</h2>
                {manager && to && canIssue && <Button asChild size="sm" variant="outline"><Link href={issueHref}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Issue letter</Link></Button>}
            </div>
            {loadError ? (
                <p className="text-sm text-muted-foreground">The letters couldn&apos;t be loaded. <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setLoadError(false); reload() }}>Try again</button></p>
            ) : !rows ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
            ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No letters issued yet.</p>
            ) : (
                <ul className="divide-y">
                    {rows.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                            <Link href={`/hr/portal/letters/${r.id}`} className="min-w-0 flex-1 truncate font-medium text-primary underline-offset-4 hover:underline">{r.title}</Link>
                            <span className="text-xs text-muted-foreground tabular-nums">{date(r.letterDate)}</span>
                            {manager && (
                                <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busy} onClick={() => remove(r)} aria-label={`Delete ${r.title} of ${date(r.letterDate)}`}>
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
