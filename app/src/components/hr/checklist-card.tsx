"use client"

import Link from "next/link"
import { useEffect, useState, useTransition } from "react"
import { CheckCircle2, ListChecks, Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteChecklist, employeeChecklists, startChecklist, tickChecklistItem, waiveChecklistItem, type ChecklistItemView, type ChecklistView } from "@/app/actions/hr/checklists"
import { CHECKLIST_KINDS, type ChecklistKind } from "@/lib/checklists"
import { unwrap } from "@/lib/action-result"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const date = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`))

/**
 * A person's onboarding (or offboarding) checklist on their employee page: start it (HR), tick tasks (each by its
 * owner; HR any), waive a task with a reason (HR). `today` marks overdue tasks.
 */
export function ChecklistCard({ employeeId, kind, hr, templates, defaultStart, today, canStart = true, refreshKey = 0, onChanged }: {
    /** Called after a tick, waive or delete (the exit card re-reads its progress) */
    onChanged?: () => void
    /** Offboarding starts with the exit, not here */
    canStart?: boolean
    /** Changes when something else (the exit card) started or removed a checklist */
    refreshKey?: number
    employeeId: string
    kind: ChecklistKind
    hr: boolean
    templates: { id: string; name: string }[]
    defaultStart: string
    today: string
}) {
    const [lists, setLists] = useState<ChecklistView[] | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [templateId, setTemplateId] = useState(templates[0]?.id ?? "")
    const [startDate, setStartDate] = useState(defaultStart)
    const [waiving, setWaiving] = useState<{ id: string; reason: string } | null>(null)
    const [busy, start] = useTransition()
    const label = CHECKLIST_KINDS[kind]

    const reload = () => employeeChecklists(employeeId).then((r) => { setLists(unwrap(r).filter((c) => c.kind === kind)); setLoadError(false) }).catch(() => setLoadError(true))
    useEffect(() => {
        let live = true
        employeeChecklists(employeeId).then((r) => { if (live) setLists(unwrap(r).filter((c) => c.kind === kind)) }).catch(() => { if (live) setLoadError(true) })
        return () => { live = false }
    }, [employeeId, kind, refreshKey])

    const run = (work: () => Promise<unknown>, ok: string | null, fail: string) => start(async () => {
        try {
            await work()
            if (ok) toast.success(ok)
            await reload()
            onChanged?.()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : fail)
        }
    })

    const tick = (i: ChecklistItemView, done: boolean) => {
        setLists((ls) => ls?.map((c) => ({ ...c, items: c.items.map((x) => (x.id === i.id ? { ...x, done } : x)) })) ?? ls)
        run(async () => unwrap(await tickChecklistItem(i.id, done)), null, "That change wasn't saved")
    }
    const waive = (i: ChecklistItemView) => {
        if (i.waivedReason) return run(async () => unwrap(await waiveChecklistItem(i.id, null)), "Task needed again", "That change wasn't saved")
        setWaiving({ id: i.id, reason: "" })
    }
    const confirmWaive = () => {
        if (!waiving) return
        const { id, reason } = waiving
        run(async () => { unwrap(await waiveChecklistItem(id, reason)); setWaiving(null) }, "Task waived", "The task couldn't be waived")
    }
    const remove = async (c: ChecklistView) => {
        if (!(await confirmAction({ title: `Delete this ${label.toLowerCase()} checklist?`, description: "Its tasks and ticks are removed. You can start it again.", confirmLabel: "Delete" }))) return
        run(async () => unwrap(await deleteChecklist(c.id)), "Checklist deleted", "The checklist couldn't be deleted")
    }

    const open = lists?.find((c) => !c.completedAt)
    const headingId = `cl-${kind}-${employeeId}`
    return (
        <section aria-labelledby={headingId} className="space-y-3 rounded-lg border bg-card p-4">
            <h2 id={headingId} className="flex items-center gap-2 text-sm font-semibold"><ListChecks className="h-4 w-4" aria-hidden="true" /> {label}</h2>
            {loadError ? (
                <p className="text-sm text-muted-foreground">The checklist couldn&apos;t be loaded. <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setLoadError(false); reload() }}>Try again</button></p>
            ) : !lists ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
            ) : (
                <>
                    {hr && canStart && !open && (
                        templates.length === 0 ? (
                            <p className="text-sm text-muted-foreground">No {label.toLowerCase()} checklist yet. <Link href="/hr/settings/checklists" className="font-medium text-primary underline-offset-4 hover:underline">Add one in HR settings</Link>.</p>
                        ) : (
                            <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(async () => unwrap(await startChecklist({ employeeId, templateId, startDate })), `${label} started`, `${label} couldn't be started`) }}>
                                <div className="grid gap-1.5">
                                    <Label htmlFor={`${headingId}-t`}>Checklist</Label>
                                    <select id={`${headingId}-t`} className="h-9 rounded-md border bg-background px-2 text-sm" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                                        {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                                    </select>
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor={`${headingId}-d`}>Starts on</Label>
                                    <Input id={`${headingId}-d`} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
                                </div>
                                <Button type="submit" size="sm" disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Start {label.toLowerCase()}</Button>
                            </form>
                        )
                    )}
                    {lists.length === 0 && (!hr || !canStart) && <p className="text-sm text-muted-foreground">{canStart ? "Not started." : "Starts when an exit is started."}</p>}
                    {lists.map((c) => (
                        <div key={c.id} className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                <p>
                                    <span className="font-medium">{c.name}</span> · from {date(c.startDate)} · {c.done} of {c.total} done
                                    {c.completedAt && <span className="ml-2 inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Complete {date(c.completedAt)}</span>}
                                </p>
                                {hr && canStart && <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busy} onClick={() => remove(c)} aria-label={`Delete the ${c.name} checklist`}><Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" /></Button>}
                            </div>
                            <progress className="h-1.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary" value={c.done} max={c.total || 1} aria-label={`${c.done} of ${c.total} tasks done`} />
                            <ul className="divide-y">
                                {c.items.map((i) => {
                                    const overdue = !i.done && !i.waivedReason && !!i.dueDate && i.dueDate < today
                                    return (
                                        <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                                            <input type="checkbox" id={`ci-${i.id}`} className="h-4 w-4 accent-[var(--primary)]" checked={i.done} disabled={!i.canTick || busy || !!i.waivedReason} onChange={(e) => tick(i, e.target.checked)} />
                                            <label htmlFor={`ci-${i.id}`} className={`min-w-0 flex-1 ${i.done || i.waivedReason ? "text-muted-foreground line-through" : ""}`}>{i.title}</label>
                                            <span className="text-xs text-muted-foreground">{i.ownerLabel}</span>
                                            {i.dueDate && <span className={`text-xs tabular-nums ${overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}>{overdue ? "Overdue · " : "Due "}{date(i.dueDate)}</span>}
                                            {i.waivedReason && <span className="w-full pl-7 text-xs text-muted-foreground">Not needed: {i.waivedReason}</span>}
                                            {hr && !i.done && waiving?.id !== i.id && <button type="button" className="text-xs text-primary underline-offset-4 hover:underline" disabled={busy} onClick={() => waive(i)}>{i.waivedReason ? "Needed after all" : "Not needed"}</button>}
                                            {waiving?.id === i.id && (
                                                <form className="flex w-full flex-wrap items-center gap-2 pl-7" onSubmit={(e) => { e.preventDefault(); confirmWaive() }}>
                                                    <Label htmlFor={`wv-${i.id}`} className="sr-only">Why this task isn&apos;t needed</Label>
                                                    <Input id={`wv-${i.id}`} className="h-8 max-w-sm" value={waiving.reason} maxLength={300} autoFocus required placeholder="Why it isn't needed for this person" onChange={(e) => setWaiving({ id: i.id, reason: e.target.value })} />
                                                    <Button type="submit" size="sm" variant="outline" disabled={busy}>Not needed</Button>
                                                    <Button type="button" size="sm" variant="ghost" onClick={() => setWaiving(null)}>Cancel</Button>
                                                </form>
                                            )}
                                        </li>
                                    )
                                })}
                            </ul>
                        </div>
                    ))}
                </>
            )}
        </section>
    )
}
