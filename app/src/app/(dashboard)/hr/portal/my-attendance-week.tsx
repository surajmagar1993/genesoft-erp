"use client"

import { useCallback, useEffect, useState, useTransition } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { toast } from "sonner"
import { getMyAttendanceWeek, requestAttendanceCorrection, type AttendanceWeek } from "@/app/actions/hr/attendance"
import { AttendanceWeekView } from "@/components/hr/attendance-week"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"
import { formatDocDate } from "../../sales/invoices/invoice-status"

const shift = (day: string, n: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)

/** The employee's week (summary + days), previous/next, and "Fix" to ask for a correction of a past day */
export function MyAttendanceWeek({ employeeId, refreshKey }: { employeeId: string; refreshKey: number }) {
    const [week, setWeek] = useState<AttendanceWeek | null>(null)
    const [start, setStart] = useState<string | undefined>(undefined)
    const [fix, setFix] = useState<{ date: string; checkIn: string; checkOut: string; reason: string } | null>(null)
    const [pending, startTransition] = useTransition()
    const [failed, setFailed] = useState(false)
    const [retry, setRetry] = useState(0)

    const load = useCallback((s: string | undefined, isCurrent: () => boolean) => {
        getMyAttendanceWeek(employeeId, s).then(
            (w) => { if (isCurrent()) { setWeek(w); setFailed(false) } },
            (err) => { if (isCurrent()) { setFailed(true); toast.error(errorMessage(err)) } },
        )
    }, [employeeId])
    // A slower answer for an earlier week never replaces a newer one
    useEffect(() => {
        let current = true
        load(start, () => current)
        return () => { current = false }
    }, [load, start, refreshKey, retry])

    if (!week) {
        return failed ? (
            <p className="rounded-lg border bg-card p-4 text-sm">Your week couldn&apos;t be loaded. <Button variant="link" className="h-auto p-0" onClick={() => setRetry((n) => n + 1)}>Try again</Button></p>
        ) : <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Loading your week…</p>
    }
    return (
        <section aria-labelledby="my-week-h" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="my-week-h" className="text-base font-semibold">My week{week.shift && <span className="ml-2 text-xs font-normal text-muted-foreground">{week.shift.name} shift, {week.shift.startTime}–{week.shift.endTime}</span>}</h3>
                <nav aria-label="Week" className="flex items-center gap-1 text-sm">
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Previous week" onClick={() => setStart(shift(week.from, -7))}><ChevronLeft className="h-4 w-4" /></Button>
                    <span className="font-medium tabular-nums">{formatDocDate(week.from)} – {formatDocDate(week.to)}</span>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Next week" onClick={() => setStart(shift(week.from, 7))}><ChevronRight className="h-4 w-4" /></Button>
                </nav>
            </div>
            <AttendanceWeekView
                days={week.days}
                summary={week.summary}
                today={week.today}
                action={(d) => d.date <= week.today && d.kind !== "LEAVE" ? (
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" aria-label={`Fix ${formatDocDate(d.date)}`} onClick={() => setFix({ date: d.date, checkIn: d.checkIn ?? "", checkOut: d.checkOut ?? "", reason: "" })}>Fix</Button>
                ) : null}
            />
            {fix && (
                <form
                    aria-label={`Correction for ${formatDocDate(fix.date)}`}
                    className="space-y-3 rounded-lg border bg-card p-4"
                    onSubmit={(e) => {
                        e.preventDefault()
                        startTransition(async () => {
                            try {
                                unwrap(await requestAttendanceCorrection({ employeeId, ...fix }))
                                toast.success("Correction sent to your manager")
                                setFix(null)
                            } catch (err) {
                                toast.error(errorMessage(err))
                            }
                        })
                    }}
                >
                    <p className="text-sm font-semibold">Correct {formatDocDate(fix.date)}</p>
                    <div className="flex flex-wrap items-end gap-2">
                        <div className="space-y-1">
                            <Label htmlFor="fx-in" className="text-xs">Check-in</Label>
                            <Input id="fx-in" type="time" value={fix.checkIn} onChange={(e) => setFix({ ...fix, checkIn: e.target.value })} className="h-9 w-32" />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="fx-out" className="text-xs">Check-out</Label>
                            <Input id="fx-out" type="time" value={fix.checkOut} onChange={(e) => setFix({ ...fix, checkOut: e.target.value })} className="h-9 w-32" />
                        </div>
                        <div className="min-w-48 flex-1 space-y-1">
                            <Label htmlFor="fx-why" className="text-xs">What happened</Label>
                            <Input id="fx-why" required maxLength={200} value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} className="h-9" placeholder="Say what happened" />
                        </div>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => setFix(null)}>Cancel</Button>
                        <Button type="submit" size="sm" disabled={pending}>Send to my manager</Button>
                    </div>
                </form>
            )}
        </section>
    )
}
