"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Download, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { cvLink, deleteCandidate, hireCandidate, moveCandidate, recordInterview, scheduleInterview } from "@/app/actions/recruitment"
import type { Stage } from "@/lib/recruitment-rules"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"
import { RECOMMENDATION_LABEL, STAGE_LABEL } from "../../labels"

function useRun() {
    const router = useRouter()
    const [pending, start] = useTransition()
    const run = (fn: () => Promise<unknown>, ok: string, after?: () => void) => start(async () => {
        try {
            await fn()
            toast.success(ok)
            after?.()
            router.refresh()
        } catch (err) {
            toast.error(errorMessage(err))
        }
    })
    return { pending, run, router }
}

export function CvButton({ id }: { id: string }) {
    const [pending, start] = useTransition()
    return (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => {
            try {
                const { url } = unwrap(await cvLink(id))
                window.location.assign(url)
            } catch (err) {
                toast.error(errorMessage(err))
            }
        })}><Download className="mr-1 h-4 w-4" aria-hidden="true" /> Download CV</Button>
    )
}

export function MoveStage({ id, stage, next, rating }: { id: string; stage: Stage; next: Stage[]; rating: number | null }) {
    const { pending, run } = useRun()
    const [to, setTo] = useState<string>(next.find((s) => s !== "REJECTED") ?? next[0] ?? stage)
    const [reason, setReason] = useState("")
    const [stars, setStars] = useState(rating ? String(rating) : "")
    return (
        <form aria-labelledby="mv-h" className="space-y-3 rounded-lg border bg-card p-4" onSubmit={(e) => {
            e.preventDefault()
            run(async () => unwrap(await moveCandidate(id, { stage: to as Stage, reason, rating: stars ? Number(stars) : null })), to === stage ? "Saved" : `Moved to ${STAGE_LABEL[to]}`, () => setReason(""))
        }}>
            <h2 id="mv-h" className="text-sm font-semibold">Move along</h2>
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                    <Label htmlFor="mv-to">Next step</Label>
                    <Select value={to} onValueChange={setTo}>
                        <SelectTrigger id="mv-to" className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value={stage}>Stay at {STAGE_LABEL[stage]}</SelectItem>
                            {next.map((s) => <SelectItem key={s} value={s}>{STAGE_LABEL[s]}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-1"><Label htmlFor="mv-rate">Your rating (1–5)</Label><Input id="mv-rate" type="number" min={1} max={5} step={1} value={stars} onChange={(e) => setStars(e.target.value)} /></div>
            </div>
            {to === "REJECTED" && <div className="space-y-1"><Label htmlFor="mv-why">Why not</Label><Input id="mv-why" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The reason, kept on the record" /></div>}
            {stage === "OFFERED" && <p className="text-xs text-muted-foreground">To hire, use Make employee below.</p>}
            <div className="flex justify-end"><Button type="submit" size="sm" disabled={pending}>Save</Button></div>
        </form>
    )
}

export function ScheduleInterview({ candidateId, interviewers }: { candidateId: string; interviewers: { id: string; name: string }[] }) {
    const { pending, run } = useRun()
    const empty = { round: "", date: "", time: "", minutes: "45", interviewerId: "none", link: "" }
    const [f, setF] = useState(empty)
    return (
        <form aria-labelledby="si-h" className="space-y-3 border-t pt-3" onSubmit={(e) => {
            e.preventDefault()
            run(async () => unwrap(await scheduleInterview(candidateId, { ...f, minutes: Number(f.minutes), interviewerId: f.interviewerId === "none" ? null : f.interviewerId })), "Interview scheduled", () => setF(empty))
        }}>
            <h3 id="si-h" className="text-sm font-medium">Schedule an interview</h3>
            <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1 sm:col-span-2"><Label htmlFor="si-round">Round</Label><Input id="si-round" required maxLength={100} value={f.round} onChange={(e) => setF({ ...f, round: e.target.value })} placeholder="Name of the round" /></div>
                <div className="space-y-1"><Label htmlFor="si-date">Date</Label><Input id="si-date" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="si-time">Time</Label><Input id="si-time" type="time" required value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                    <Label htmlFor="si-who">Interviewer</Label>
                    <Select value={f.interviewerId} onValueChange={(v) => setF({ ...f, interviewerId: v })}>
                        <SelectTrigger id="si-who" className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="none">Not set</SelectItem>{interviewers.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                    </Select>
                </div>
                <div className="space-y-1"><Label htmlFor="si-min">Minutes</Label><Input id="si-min" type="number" required min={5} max={480} value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></div>
                <div className="space-y-1 sm:col-span-2"><Label htmlFor="si-link">Meeting link</Label><Input id="si-link" type="url" maxLength={500} value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https:// link (optional)" /></div>
            </div>
            <p className="text-xs text-muted-foreground">Times are your business&apos;s local time.</p>
            <div className="flex justify-end"><Button type="submit" size="sm" disabled={pending}>Schedule</Button></div>
        </form>
    )
}

export function RecordInterview({ id, round }: { id: string; round: string }) {
    const { pending, run } = useRun()
    const [open, setOpen] = useState(false)
    const [f, setF] = useState({ status: "COMPLETED", rating: "", feedback: "", recommendation: "HIRE" })
    if (!open) return <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen(true)} aria-label={`Record how ${round} went`}>Record outcome</Button>
    const done = f.status === "COMPLETED"
    return (
        <form className="space-y-2 rounded-md border p-3" aria-label={`Outcome of ${round}`} onSubmit={(e) => {
            e.preventDefault()
            run(async () => unwrap(await recordInterview(id, { status: f.status as "COMPLETED", rating: done ? Number(f.rating) : null, feedback: f.feedback, recommendation: done ? (f.recommendation as "HIRE") : null })), "Saved")
        }}>
            <div className="grid gap-2 sm:grid-cols-3">
                <div className="space-y-1">
                    <Label htmlFor={`ro-st-${id}`}>What happened</Label>
                    <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v })}>
                        <SelectTrigger id={`ro-st-${id}`} className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="COMPLETED">Done</SelectItem><SelectItem value="NO_SHOW">No-show</SelectItem><SelectItem value="CANCELLED">Cancelled</SelectItem></SelectContent>
                    </Select>
                </div>
                {done && <div className="space-y-1"><Label htmlFor={`ro-r-${id}`}>Rating (1–5)</Label><Input id={`ro-r-${id}`} type="number" required min={1} max={5} step={1} value={f.rating} onChange={(e) => setF({ ...f, rating: e.target.value })} /></div>}
                {done && (
                    <div className="space-y-1">
                        <Label htmlFor={`ro-rec-${id}`}>Recommendation</Label>
                        <Select value={f.recommendation} onValueChange={(v) => setF({ ...f, recommendation: v })}>
                            <SelectTrigger id={`ro-rec-${id}`} className="w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>{Object.entries(RECOMMENDATION_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                )}
            </div>
            {done && <div className="space-y-1"><Label htmlFor={`ro-fb-${id}`}>Feedback</Label><Textarea id={`ro-fb-${id}`} required rows={3} maxLength={4000} value={f.feedback} onChange={(e) => setF({ ...f, feedback: e.target.value })} placeholder="What stood out" /></div>}
            <div className="flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" size="sm" disabled={pending}>Save</Button></div>
        </form>
    )
}

export function HireForm({ id, name, email, currency }: { id: string; name: string; email: string; currency: string }) {
    const { pending, run, router } = useRun()
    const [first, ...rest] = name.split(" ")
    const [f, setF] = useState({ firstName: first ?? "", lastName: rest.join(" "), email, joiningDate: "", basicSalary: "" })
    return (
        <form aria-labelledby="hire-h" className="space-y-3 rounded-lg border bg-card p-4" onSubmit={(e) => {
            e.preventDefault()
            run(async () => {
                const { employeeId } = unwrap(await hireCandidate(id, { ...f, basicSalary: Number(f.basicSalary) }))
                router.push(`/hr/employees/${employeeId}/edit`)
            }, `${name} is now an employee`)
        }}>
            <h2 id="hire-h" className="text-base font-semibold">Make employee</h2>
            <p className="text-sm text-muted-foreground">Creates their employee record from the job (department, designation, kind of job). The job closes when all its openings are filled.</p>
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="h-first">First name</Label><Input id="h-first" required maxLength={80} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="h-last">Last name</Label><Input id="h-last" maxLength={80} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="h-email">Work email</Label><Input id="h-email" type="email" required maxLength={200} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="h-join">Joining date</Label><Input id="h-join" type="date" required value={f.joiningDate} onChange={(e) => setF({ ...f, joiningDate: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="h-sal">Monthly salary ({currency})</Label><Input id="h-sal" type="number" required min={1} value={f.basicSalary} onChange={(e) => setF({ ...f, basicSalary: e.target.value })} /></div>
            </div>
            <div className="flex justify-end"><Button type="submit" disabled={pending}>Make employee</Button></div>
        </form>
    )
}

export function DeleteCandidate({ id, name, jobId }: { id: string; name: string; jobId: string }) {
    const { pending, run, router } = useRun()
    return (
        <Button size="sm" variant="outline" className="text-destructive" disabled={pending} onClick={async () => {
            if (!(await confirmAction(`Delete ${name}, their CV and interview notes? This can't be undone.`))) return
            run(async () => { unwrap(await deleteCandidate(id)); router.push(`/hr/recruitment/jobs/${jobId}`) }, "Candidate deleted")
        }}><Trash2 className="mr-1 h-4 w-4" aria-hidden="true" /> Delete</Button>
    )
}
