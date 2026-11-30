"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteShift, saveShift, type ShiftInput, type ShiftRow } from "@/app/actions/hr/shifts"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

/** Add or edit a shift (full page) */
export function ShiftForm({ shift, canEdit }: { shift: ShiftRow | null; canEdit: boolean }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [f, setF] = useState<ShiftInput>({
        id: shift?.id, name: shift?.name ?? "", startTime: shift?.startTime ?? "", endTime: shift?.endTime ?? "",
        graceMinutes: shift?.graceMinutes ?? 0, breakMinutes: shift?.breakMinutes ?? 0, halfDayBelowHours: shift?.halfDayBelowHours ?? null,
        isDefault: shift?.isDefault ?? false, isActive: shift?.isActive ?? true,
    })
    const set = <K extends keyof ShiftInput>(k: K, v: ShiftInput[K]) => setF((s) => ({ ...s, [k]: v }))
    const overnight = f.startTime && f.endTime && f.endTime <= f.startTime

    return (
        <form
            className="mx-auto max-w-2xl space-y-4"
            onSubmit={(e) => {
                e.preventDefault()
                start(async () => {
                    try {
                        const { id } = unwrap(await saveShift(f))
                        toast.success(shift ? "Shift saved" : "Shift added. Put people on it below.")
                        router.push(shift ? "/hr/settings/shifts" : `/hr/settings/shifts/${id}`)
                    } catch (err) {
                        toast.error(errorMessage(err))
                    }
                })
            }}
        >
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to shifts">
                    <Link href="/hr/settings/shifts"><ArrowLeft className="h-4 w-4" /></Link>
                </Button>
                <h1 className="text-xl font-semibold">{shift ? shift.name : "New shift"}</h1>
            </div>
            <fieldset disabled={!canEdit || pending} className="space-y-4 rounded-lg border bg-card p-4">
                {!canEdit && <p className="text-sm text-muted-foreground">Only managers can change shifts, and only when shifts are in your plan.</p>}
                <div className="space-y-1">
                    <Label htmlFor="sh-name">Name</Label>
                    <Input id="sh-name" required maxLength={60} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Name of the shift" />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1">
                        <Label htmlFor="sh-start">Starts</Label>
                        <Input id="sh-start" type="time" required value={f.startTime} onChange={(e) => set("startTime", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="sh-end">Ends</Label>
                        <Input id="sh-end" type="time" required value={f.endTime} onChange={(e) => set("endTime", e.target.value)} aria-describedby="sh-end-hint" />
                        <p id="sh-end-hint" className="text-xs text-muted-foreground">{overnight ? "Ends the next day (a night shift)" : "Your business's local time"}</p>
                    </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1">
                        <Label htmlFor="sh-grace">Grace (minutes)</Label>
                        <Input id="sh-grace" type="number" min={0} max={120} step={1} value={f.graceMinutes} onChange={(e) => set("graceMinutes", Number(e.target.value))} aria-describedby="sh-grace-hint" />
                        <p id="sh-grace-hint" className="text-xs text-muted-foreground">Check-in later than this is late</p>
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="sh-break">Break (minutes)</Label>
                        <Input id="sh-break" type="number" min={0} max={240} step={1} value={f.breakMinutes} onChange={(e) => set("breakMinutes", Number(e.target.value))} aria-describedby="sh-break-hint" />
                        <p id="sh-break-hint" className="text-xs text-muted-foreground">Planned, unpaid</p>
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="sh-half">Half day below (hours)</Label>
                        <Input id="sh-half" type="number" min={0.5} max={24} step={0.25} value={f.halfDayBelowHours ?? ""} onChange={(e) => set("halfDayBelowHours", e.target.value === "" ? null : Number(e.target.value))} aria-describedby="sh-half-hint" />
                        <p id="sh-half-hint" className="text-xs text-muted-foreground">Leave empty to never count a half day</p>
                    </div>
                </div>
                <label className="flex items-center justify-between gap-3 text-sm">
                    <span><span className="font-medium">Default shift</span><span className="block text-muted-foreground">For everyone without a shift of their own.</span></span>
                    <Switch checked={f.isDefault} onCheckedChange={(v) => set("isDefault", v)} aria-label="Default shift" />
                </label>
                <label className="flex items-center justify-between gap-3 text-sm">
                    <span><span className="font-medium">Active</span><span className="block text-muted-foreground">Switched-off shifts don&apos;t apply; days already recorded keep theirs.</span></span>
                    <Switch checked={f.isActive} onCheckedChange={(v) => set("isActive", v)} aria-label="Active" />
                </label>
            </fieldset>
            {canEdit && (
                <div className="flex flex-wrap justify-between gap-2">
                    {shift ? (
                        <Button type="button" variant="outline" className="text-destructive" disabled={pending} onClick={async () => {
                            if (!(await confirmAction(`Delete ${shift.name}? This can't be undone.`))) return
                            start(async () => {
                                try {
                                    unwrap(await deleteShift(shift.id))
                                    toast.success("Shift deleted")
                                    router.push("/hr/settings/shifts")
                                } catch (err) {
                                    toast.error(errorMessage(err))
                                }
                            })
                        }}><Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Delete</Button>
                    ) : <span />}
                    <Button type="submit" disabled={pending}>{shift ? "Save" : "Add shift"}</Button>
                </div>
            )}
        </form>
    )
}
