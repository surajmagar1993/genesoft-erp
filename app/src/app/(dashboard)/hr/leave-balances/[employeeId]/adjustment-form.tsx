"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Trash2 } from "lucide-react"
import { toast } from "sonner"
import { addLeaveAdjustment, deleteLeaveAdjustment, type LeaveAdjustmentInput } from "@/app/actions/hr/leave-balances"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

/** Add days to (or take them off) one leave type's balance for this leave year, with a reason */
export function AdjustmentForm({ employeeId, year, types }: { employeeId: string; year: number; types: { id: string; name: string }[] }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const empty = { leaveTypeId: types[0]?.id ?? "", days: "", kind: "GRANT" as LeaveAdjustmentInput["kind"], reason: "" }
    const [f, setF] = useState(empty)
    return (
        <form
            aria-labelledby="add-adj-h"
            className="space-y-3 rounded-lg border bg-card p-4"
            onSubmit={(e) => {
                e.preventDefault()
                start(async () => {
                    try {
                        unwrap(await addLeaveAdjustment({ employeeId, year, leaveTypeId: f.leaveTypeId, days: Number(f.days), kind: f.kind, reason: f.reason }))
                        toast.success("Balance adjusted")
                        setF(empty)
                        router.refresh()
                    } catch (err) {
                        toast.error(errorMessage(err))
                    }
                })
            }}
        >
            <h2 id="add-adj-h" className="text-base font-semibold">Adjust balance</h2>
            <div className="grid gap-3 sm:grid-cols-[1fr_7rem_10rem]">
                <div className="space-y-1">
                    <Label htmlFor="adj-type">Leave type</Label>
                    <Select value={f.leaveTypeId} onValueChange={(v) => setF({ ...f, leaveTypeId: v })}>
                        <SelectTrigger id="adj-type" className="w-full"><SelectValue placeholder="Choose a leave type" /></SelectTrigger>
                        <SelectContent>{types.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                    </Select>
                </div>
                <div className="space-y-1">
                    <Label htmlFor="adj-days">Days</Label>
                    <Input id="adj-days" type="number" step={0.5} min={-366} max={366} required value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} aria-describedby="adj-days-hint" />
                </div>
                <div className="space-y-1">
                    <Label htmlFor="adj-kind">Kind</Label>
                    <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v as LeaveAdjustmentInput["kind"] })}>
                        <SelectTrigger id="adj-kind" className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="OPENING">Opening balance</SelectItem>
                            <SelectItem value="GRANT">Granted</SelectItem>
                            <SelectItem value="CORRECTION">Correction</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>
            <p id="adj-days-hint" className="text-xs text-muted-foreground">Use a minus to take days off, e.g. for a correction. Whole or half days.</p>
            <div className="space-y-1">
                <Label htmlFor="adj-reason">Reason</Label>
                <Input id="adj-reason" required maxLength={200} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="Why the balance changes" />
            </div>
            <div className="flex justify-end"><Button type="submit" disabled={pending}>Save adjustment</Button></div>
        </form>
    )
}

export function DeleteAdjustmentButton({ id }: { id: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    return (
        <Button variant="ghost" size="icon" aria-label="Remove this adjustment" disabled={pending} onClick={async () => {
            if (!(await confirmAction("Remove this adjustment? The balance goes back to what it was without it."))) return
            start(async () => {
                try {
                    unwrap(await deleteLeaveAdjustment(id))
                    toast.success("Adjustment removed")
                    router.refresh()
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <Trash2 className="h-4 w-4" />
        </Button>
    )
}
