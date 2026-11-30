"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { enrol, setEnrollment } from "@/app/actions/hr/performance"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"
import { ENROLMENT_LABEL } from "../../labels"

type E = { id: string; employee: string; number: string; status: string; score: number | null }

function Row({ e, canEdit }: { e: E; canEdit: boolean }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [status, setStatus] = useState(e.status)
    const [score, setScore] = useState(e.score?.toString() ?? "")
    return (
        <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>{e.employee} <span className="text-xs text-muted-foreground">{e.number}</span></span>
            {canEdit ? (
                <span className="flex flex-wrap items-center gap-2">
                    <Select value={status} onValueChange={setStatus}>
                        <SelectTrigger className="h-8 w-36" aria-label={`Status for ${e.employee}`}><SelectValue /></SelectTrigger>
                        <SelectContent>{Object.entries(ENROLMENT_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                    </Select>
                    <Input type="number" min={0} max={100} step={0.5} value={score} onChange={(ev) => setScore(ev.target.value)} className="h-8 w-24" aria-label={`Score for ${e.employee} (0–100)`} placeholder="Score" />
                    <Button size="sm" variant="outline" className="h-8" disabled={pending} onClick={() => start(async () => {
                        try {
                            unwrap(await setEnrollment(e.id, { status: status as never, score: score === "" ? null : Number(score) }))
                            toast.success("Saved")
                            router.refresh()
                        } catch (err) {
                            toast.error(errorMessage(err))
                        }
                    })}>Save</Button>
                </span>
            ) : <span className="text-muted-foreground">{ENROLMENT_LABEL[e.status]}{e.score !== null ? ` · ${e.score}` : ""}</span>}
        </li>
    )
}

export function Enrolments({ programId, enrollments, toEnrol, seatsLeft, open, canEdit }: { programId: string; enrollments: E[]; toEnrol: { id: string; name: string; number: string }[]; seatsLeft: number; open: boolean; canEdit: boolean }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [picked, setPicked] = useState<string[]>([])
    return (
        <section aria-labelledby="en-h" className="space-y-3 rounded-lg border bg-card p-4">
            <h2 id="en-h" className="text-base font-semibold">People ({enrollments.length}) <span className="text-sm font-normal text-muted-foreground">{seatsLeft} seat{seatsLeft === 1 ? "" : "s"} left</span></h2>
            {enrollments.length === 0 ? <p className="text-sm text-muted-foreground">Nobody enrolled yet.</p> : <ul className="divide-y">{enrollments.map((e) => <Row key={e.id} e={e} canEdit={canEdit} />)}</ul>}
            {canEdit && open && toEnrol.length > 0 && seatsLeft > 0 && (
                <form className="space-y-2 border-t pt-3" onSubmit={(ev) => {
                    ev.preventDefault()
                    start(async () => {
                        try {
                            const { enrolled } = unwrap(await enrol(programId, picked))
                            toast.success(`${enrolled} enrolled`)
                            setPicked([])
                            router.refresh()
                        } catch (err) {
                            toast.error(errorMessage(err))
                        }
                    })
                }}>
                    <fieldset>
                        <legend className="text-sm font-medium">Enrol people</legend>
                        <div className="mt-1 grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2">
                            {toEnrol.map((p) => (
                                <label key={p.id} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted/50">
                                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={picked.includes(p.id)} onChange={(ev) => setPicked(ev.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />
                                    {p.name} <span className="text-xs text-muted-foreground">{p.number}</span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                    <Button type="submit" size="sm" disabled={pending || picked.length === 0}>Enrol {picked.length || ""}</Button>
                </form>
            )}
        </section>
    )
}
