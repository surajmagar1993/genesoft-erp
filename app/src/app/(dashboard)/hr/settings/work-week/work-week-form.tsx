"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import { saveWorkWeek } from "@/app/actions/hr/holidays"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const NONE = "none"

export function WorkWeekForm(p: { weekend: number[]; compOffLeaveTypeId: string | null; paidTypes: { id: string; name: string }[]; policies: boolean; canEdit: boolean }) {
    const [weekend, setWeekend] = useState<number[]>(p.weekend)
    const [compOff, setCompOff] = useState(p.compOffLeaveTypeId ?? NONE)
    const [pending, start] = useTransition()
    const order = [1, 2, 3, 4, 5, 6, 0]
    return (
        <form
            className="mx-auto max-w-2xl space-y-4"
            onSubmit={(e) => {
                e.preventDefault()
                start(async () => {
                    try {
                        unwrap(await saveWorkWeek({ weekend, compOffLeaveTypeId: compOff === NONE ? null : compOff }))
                        toast.success("Work week saved")
                    } catch (err) {
                        toast.error(errorMessage(err))
                    }
                })
            }}
        >
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to HR settings">
                    <Link href="/hr/settings"><ArrowLeft className="h-4 w-4" /></Link>
                </Button>
                <h1 className="text-xl font-semibold">Work week and comp-off</h1>
            </div>
            <fieldset disabled={!p.canEdit || !p.policies || pending} className="space-y-4 rounded-lg border bg-card p-4">
                {!p.policies && <p className="text-sm text-muted-foreground">The work week, holidays and comp-off come with leave policies, which aren&apos;t in your plan. Every day counts as a working day.</p>}
                {p.policies && !p.canEdit && <p className="text-sm text-muted-foreground">Only managers can change these.</p>}
                <div role="group" aria-labelledby="wk-h" className="space-y-2">
                    <p id="wk-h" className="text-sm font-medium">Weekend days</p>
                    <p className="text-sm text-muted-foreground">Leave doesn&apos;t count them, and working on them can earn comp-off.{weekend.length === 0 ? " None chosen: every day counts as a working day." : ""}</p>
                    <div className="flex flex-wrap gap-2">
                        {order.map((d) => (
                            <label key={d} className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary">
                                <input type="checkbox" className="h-4 w-4 accent-primary" checked={weekend.includes(d)} onChange={(e) => setWeekend(e.target.checked ? [...weekend, d] : weekend.filter((x) => x !== d))} />
                                {DAYS[d]}
                            </label>
                        ))}
                    </div>
                </div>
                <div className="space-y-1">
                    <Label htmlFor="co-type">Comp-off is added to</Label>
                    <Select value={compOff} onValueChange={setCompOff}>
                        <SelectTrigger id="co-type" className="w-full sm:w-72"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value={NONE}>No comp-off</SelectItem>
                            {p.paidTypes.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                        </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">A paid leave type, often one called Compensatory off with no yearly days. Approved comp-off adds days to it.</p>
                </div>
            </fieldset>
            {p.canEdit && p.policies && <div className="flex justify-end"><Button type="submit" disabled={pending}>Save</Button></div>}
        </form>
    )
}
