"use client"

import { useEffect, useState, useTransition } from "react"
import { ListChecks } from "lucide-react"
import { toast } from "sonner"
import { myChecklistTasks, tickChecklistItem, type MyTaskRow } from "@/app/actions/hr/checklists"
import { unwrap } from "@/lib/action-result"

const date = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`))

/** My Space: onboarding/offboarding tasks the signed-in person ticks (their own, and manager tasks for their team) */
export function MyTasksCard({ today }: { today: string }) {
    const [rows, setRows] = useState<MyTaskRow[] | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [busy, start] = useTransition()

    const reload = () => myChecklistTasks().then((r) => { setRows(unwrap(r)); setLoadError(false) }).catch(() => setLoadError(true))
    useEffect(() => {
        let live = true
        myChecklistTasks().then((r) => { if (live) setRows(unwrap(r)) }).catch(() => { if (live) setLoadError(true) })
        return () => { live = false }
    }, [])

    const tick = (t: MyTaskRow, done: boolean) => {
        setRows((rs) => rs?.map((x) => (x.id === t.id ? { ...x, done } : x)) ?? rs)
        start(async () => {
            try {
                unwrap(await tickChecklistItem(t.id, done))
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "That change wasn't saved")
            }
            await reload()
        })
    }

    if (rows && rows.length === 0 && !loadError) return null // nothing to do: no card
    return (
        <section aria-labelledby="my-tasks" className="space-y-3 rounded-lg border bg-card p-4">
            <h2 id="my-tasks" className="flex items-center gap-2 text-sm font-semibold"><ListChecks className="h-4 w-4" aria-hidden="true" /> My tasks</h2>
            {loadError ? (
                <p className="text-sm text-muted-foreground">Your tasks couldn&apos;t be loaded. <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setLoadError(false); reload() }}>Try again</button></p>
            ) : !rows ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
            ) : (
                <ul className="divide-y">
                    {rows.map((t) => {
                        const overdue = !t.done && !!t.dueDate && t.dueDate < today
                        return (
                            <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                                <input type="checkbox" id={`mt-${t.id}`} className="h-4 w-4 accent-[var(--primary)]" checked={t.done} disabled={busy} onChange={(e) => tick(t, e.target.checked)} />
                                <label htmlFor={`mt-${t.id}`} className={`min-w-0 flex-1 ${t.done ? "text-muted-foreground line-through" : ""}`}>{t.title}{!t.mine && <span className="text-muted-foreground"> · for {t.person}</span>}</label>
                                <span className="text-xs text-muted-foreground">{t.checklist}</span>
                                {t.dueDate && <span className={`text-xs tabular-nums ${overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}>{overdue ? "Overdue · " : "Due "}{date(t.dueDate)}</span>}
                            </li>
                        )
                    })}
                </ul>
            )}
        </section>
    )
}
