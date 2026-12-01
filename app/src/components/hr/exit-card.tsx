"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { DoorOpen, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { cancelExit, completeExit, getEmployeeExit, saveExitInterview, startExit, type ExitView } from "@/app/actions/hr/exits"
import { unwrap } from "@/lib/action-result"
import { confirmAction } from "@/components/confirm-dialog"
import { ChecklistCard } from "@/components/hr/checklist-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const date = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`))
const TYPE = { RESIGNATION: "Resignation", TERMINATION: "Termination" } as const

/** Employee page, Full HR: the exit and its offboarding checklist together (starting an exit starts the checklist) */
export function OffboardingSection(props: { employeeId: string; employeeName: string; hasLeft: boolean; today: string; templates: { id: string; name: string }[]; letterTemplates: { relieving: string | null; experience: string | null } }) {
    const [key, setKey] = useState(0)
    const [exitKey, setExitKey] = useState(0)
    return (
        <>
            <ExitCard {...props} reloadKey={exitKey} onChanged={() => setKey((k) => k + 1)} />
            <ChecklistCard employeeId={props.employeeId} kind="OFFBOARDING" hr templates={[]} defaultStart={props.today} today={props.today} canStart={false} refreshKey={key} onChanged={() => setExitKey((k) => k + 1)} />
        </>
    )
}

function ExitCard({ employeeId, employeeName, hasLeft, today, templates, letterTemplates, onChanged, reloadKey }: { employeeId: string; employeeName: string; hasLeft: boolean; today: string; templates: { id: string; name: string }[]; letterTemplates: { relieving: string | null; experience: string | null }; onChanged: () => void; reloadKey: number }) {
    const router = useRouter()
    const [exit, setExit] = useState<ExitView | null | undefined>(undefined)
    const [loadError, setLoadError] = useState(false)
    const [starting, setStarting] = useState(false)
    const [form, setForm] = useState({ type: "RESIGNATION", noticeDate: today, lastWorkingDay: "", reason: "", checklistTemplateId: templates[0]?.id ?? "" })
    const [answers, setAnswers] = useState<Record<number, string>>({})
    const [busy, start] = useTransition()

    const reload = () => getEmployeeExit(employeeId).then((r) => { setExit(unwrap(r)); setLoadError(false) }).catch(() => setLoadError(true))
    useEffect(() => {
        let live = true
        getEmployeeExit(employeeId).then((r) => { if (live) setExit(unwrap(r)) }).catch(() => { if (live) setLoadError(true) })
        return () => { live = false }
    }, [employeeId, reloadKey])

    const run = (work: () => Promise<unknown>, ok: string, fail: string, after?: () => void) => start(async () => {
        try {
            await work()
            toast.success(ok)
            after?.()
            await reload()
            onChanged()
            router.refresh()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : fail)
        }
    })

    const questions = exit ? (exit.interview.length ? exit.interview.map((r) => r.question) : exit.questions) : []
    const answerOf = (i: number) => answers[i] ?? exit?.interview[i]?.answer ?? ""

    return (
        <section aria-labelledby={`exit-${employeeId}`} className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={`exit-${employeeId}`} className="flex items-center gap-2 text-sm font-semibold"><DoorOpen className="h-4 w-4" aria-hidden="true" /> Exit</h2>
                {exit === null && !starting && !hasLeft && <Button size="sm" variant="outline" onClick={() => setStarting(true)}>Start exit</Button>}
            </div>

            {loadError ? (
                <p className="text-sm text-muted-foreground">The exit couldn&apos;t be loaded. <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setLoadError(false); reload() }}>Try again</button></p>
            ) : exit === undefined ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
            ) : exit === null ? (
                starting ? (
                    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(async () => unwrap(await startExit({ employeeId, ...form, checklistTemplateId: form.checklistTemplateId || null })), "Exit started", "The exit couldn't be started", () => setStarting(false)) }}>
                        <fieldset className="sm:col-span-2">
                            <legend className="mb-1.5 text-sm font-medium">Leaving by</legend>
                            <div className="flex gap-4 text-sm">
                                {(Object.keys(TYPE) as (keyof typeof TYPE)[]).map((t) => (
                                    <label key={t} className="flex items-center gap-1.5"><input type="radio" name="exit-type" value={t} checked={form.type === t} onChange={() => setForm({ ...form, type: t })} className="accent-[var(--primary)]" /> {TYPE[t]}</label>
                                ))}
                            </div>
                        </fieldset>
                        <div className="grid gap-1.5">
                            <Label htmlFor="exit-notice">{form.type === "RESIGNATION" ? "Resignation given on" : "Decided on"}</Label>
                            <Input id="exit-notice" type="date" value={form.noticeDate} onChange={(e) => setForm({ ...form, noticeDate: e.target.value })} required />
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="exit-last">Last working day</Label>
                            <Input id="exit-last" type="date" min={form.noticeDate} value={form.lastWorkingDay} onChange={(e) => setForm({ ...form, lastWorkingDay: e.target.value })} required />
                        </div>
                        <div className="grid gap-1.5 sm:col-span-2">
                            <Label htmlFor="exit-reason">Reason (HR only, optional)</Label>
                            <textarea id="exit-reason" rows={2} maxLength={2000} className="w-full rounded-md border bg-background p-2 text-sm" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Enter the reason for leaving" />
                        </div>
                        <div className="grid gap-1.5 sm:col-span-2">
                            <Label htmlFor="exit-checklist">Offboarding checklist</Label>
                            <select id="exit-checklist" className="h-9 rounded-md border bg-background px-2 text-sm" value={form.checklistTemplateId} onChange={(e) => setForm({ ...form, checklistTemplateId: e.target.value })}>
                                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                                <option value="">No checklist</option>
                            </select>
                            {templates.length === 0 && <p className="text-xs text-muted-foreground">No offboarding checklist yet: <Link href="/hr/settings/checklists" className="text-primary underline-offset-4 hover:underline">add one in HR settings</Link> to track handover and clearances.</p>}
                        </div>
                        <div className="flex flex-wrap gap-2 sm:col-span-2">
                            <Button type="submit" size="sm" disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Start exit</Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => setStarting(false)}>Cancel</Button>
                        </div>
                        <p className="text-xs text-muted-foreground sm:col-span-2">{employeeName} stays active (pay and leave carry on) until you complete the exit.</p>
                    </form>
                ) : (
                    <p className="text-sm text-muted-foreground">{hasLeft ? "Already marked as left (before exits were recorded)." : "No exit in progress."}</p>
                )
            ) : (
                <div className="space-y-4">
                    <dl className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Leaving by</dt><dd>{TYPE[exit.type]}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Notice</dt><dd className="tabular-nums">{date(exit.noticeDate)}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Last working day</dt><dd className="tabular-nums">{date(exit.lastWorkingDay)}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Status</dt><dd>{exit.status === "COMPLETED" ? `Completed ${date(exit.completedAt!)}` : exit.lastWorkingDay < today ? "Last day passed: complete the exit" : "In progress"}</dd></div>
                        {exit.reason && <div className="sm:col-span-2"><dt className="text-muted-foreground">Reason</dt><dd className="whitespace-pre-wrap">{exit.reason}</dd></div>}
                    </dl>

                    <div className="space-y-2 border-t pt-3">
                        <h3 className="text-sm font-semibold">Exit interview <span className="font-normal text-muted-foreground">(HR only{exit.interviewedAt ? `, recorded ${date(exit.interviewedAt)}` : ""})</span></h3>
                        {questions.length === 0 ? (
                            <p className="text-sm text-muted-foreground">No questions yet. <Link href="/hr/settings/exit-interview" className="text-primary underline-offset-4 hover:underline">Write your exit interview questions</Link>.</p>
                        ) : exit.status === "OPEN" ? (
                            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => unwrap(await saveExitInterview(exit.id, questions.map((q, i) => ({ question: q, answer: answerOf(i) })))), "Exit interview saved", "The answers couldn't be saved", () => setAnswers({})) }}>
                                {questions.map((q, i) => (
                                    <div key={i} className="grid gap-1.5">
                                        <Label htmlFor={`xq-${i}`}>{q}</Label>
                                        <textarea id={`xq-${i}`} rows={2} maxLength={4000} className="w-full rounded-md border bg-background p-2 text-sm" value={answerOf(i)} onChange={(e) => setAnswers((a) => ({ ...a, [i]: e.target.value }))} placeholder="Enter the answer" />
                                    </div>
                                ))}
                                <Button type="submit" size="sm" variant="outline" disabled={busy}>Save answers</Button>
                            </form>
                        ) : exit.interview.length ? (
                            <dl className="space-y-2 text-sm">{exit.interview.map((r, i) => <div key={i}><dt className="font-medium">{r.question}</dt><dd className="whitespace-pre-wrap text-muted-foreground">{r.answer || "—"}</dd></div>)}</dl>
                        ) : <p className="text-sm text-muted-foreground">Not recorded.</p>}
                    </div>

                    {exit.status === "OPEN" ? (
                        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                            <Button size="sm" disabled={busy || (exit.checklist !== null && !exit.checklist.complete) || exit.lastWorkingDay > today} onClick={async () => {
                                if (await confirmAction({ title: "Complete this exit?", description: `${employeeName} will be marked ${exit.type === "RESIGNATION" ? "Resigned" : "Terminated"} with ${date(exit.lastWorkingDay)} as the last working day.`, confirmLabel: "Complete exit" }))
                                    run(async () => unwrap(await completeExit(exit.id)), "Exit completed", "The exit couldn't be completed")
                            }}>Complete exit</Button>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={async () => {
                                if (await confirmAction({ title: "Cancel this exit?", description: `${employeeName} stays. The offboarding tasks are removed; the cancelled exit is kept in the activity log.`, confirmLabel: "Cancel exit", cancelLabel: "Keep it" }))
                                    run(async () => unwrap(await cancelExit(exit.id)), "Exit cancelled", "The exit couldn't be cancelled")
                            }}>Cancel exit</Button>
                            {exit.lastWorkingDay > today && <p className="w-full text-xs text-muted-foreground">Complete it on or after {date(exit.lastWorkingDay)}; until then they keep working and are paid as usual.</p>}
                            {exit.checklist && !exit.checklist.complete && <p className="w-full text-xs text-muted-foreground">{exit.checklist.total - exit.checklist.done} offboarding task{exit.checklist.total - exit.checklist.done === 1 ? "" : "s"} still open: tick or mark them not needed to complete the exit.</p>}
                        </div>
                    ) : (
                        <p className="border-t pt-3 text-sm">
                            Next: {letterTemplates.relieving ? <Link href={`/hr/employees/${employeeId}/letters/new?template=${letterTemplates.relieving}`} className="font-medium text-primary underline-offset-4 hover:underline">issue the relieving letter</Link> : "a relieving letter"}
                            {" · "}
                            {letterTemplates.experience ? <Link href={`/hr/employees/${employeeId}/letters/new?template=${letterTemplates.experience}`} className="font-medium text-primary underline-offset-4 hover:underline">issue the experience letter</Link> : "an experience letter"}
                            {!(letterTemplates.relieving && letterTemplates.experience) && <> (<Link href="/hr/settings/letters" className="text-primary underline-offset-4 hover:underline">add letter templates</Link>)</>}
                        </p>
                    )}
                </div>
            )}
        </section>
    )
}
