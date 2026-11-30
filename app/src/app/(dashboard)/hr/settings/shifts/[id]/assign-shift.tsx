"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { assignShift } from "@/app/actions/hr/shifts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

/** Put people on this shift from a date */
export function AssignShift({ shiftId, today, employees, canEdit }: { shiftId: string; today: string; employees: { id: string; name: string; number: string; onThisShift: boolean; hasOwnShift: boolean }[]; canEdit: boolean }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [picked, setPicked] = useState<string[]>([])
    const [from, setFrom] = useState(today)
    const on = employees.filter((e) => e.onThisShift)
    return (
        <section aria-labelledby="as-h" className="space-y-3 rounded-lg border bg-card p-4">
            <h2 id="as-h" className="text-base font-semibold">People on this shift</h2>
            <p className="text-sm text-muted-foreground">{on.length ? on.map((e) => e.name).join(", ") : "Nobody has been put on it yet."}</p>
            {canEdit && employees.length > 0 && (
                <form
                    className="space-y-3 border-t pt-3"
                    onSubmit={(e) => {
                        e.preventDefault()
                        start(async () => {
                            try {
                                const { assigned } = unwrap(await assignShift({ shiftId, employeeIds: picked, fromDate: from }))
                                toast.success(`${assigned} ${assigned === 1 ? "person" : "people"} on this shift from ${from}`)
                                setPicked([])
                                router.refresh()
                            } catch (err) {
                                toast.error(errorMessage(err))
                            }
                        })
                    }}
                >
                    <fieldset className="space-y-2">
                        <legend className="text-sm font-medium">Put on this shift</legend>
                        <div className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
                            {employees.map((e) => (
                                <label key={e.id} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted/50">
                                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={picked.includes(e.id)} onChange={(ev) => setPicked(ev.target.checked ? [...picked, e.id] : picked.filter((x) => x !== e.id))} />
                                    <span>{e.name} <span className="text-xs text-muted-foreground">{e.number}{e.onThisShift ? " · on it" : e.hasOwnShift ? " · another shift" : ""}</span></span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                    <div className="flex flex-wrap items-end gap-2">
                        <div className="space-y-1">
                            <Label htmlFor="as-from">From</Label>
                            <Input id="as-from" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} className="w-44" />
                        </div>
                        <Button type="submit" disabled={pending || picked.length === 0}>Put {picked.length || ""} on this shift</Button>
                    </div>
                </form>
            )}
        </section>
    )
}
