"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Lock } from "lucide-react"
import { toast } from "sonner"
import { setPeriodLock } from "@/app/actions/finance/period-lock"
import { unwrap } from "@/lib/action-result"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const dayBefore = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/** Admin: set the lock date (before today); opening a locked period needs a reason */
export function LockForm({ lockDate, today }: { lockDate: string | null; today: string }) {
    const router = useRouter()
    const [to, setTo] = useState(lockDate ?? "")
    const [reason, setReason] = useState("")
    const [pending, start] = useTransition()
    const opening = !!lockDate && (!to || to < lockDate)

    const save = (value: string | null) => start(async () => {
        try {
            unwrap(await setPeriodLock({ lockDate: value, reason }))
            toast.success(value ? "Books locked" : "Lock removed")
            setReason("")
            router.refresh()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The lock date couldn't be saved")
        }
    })

    // Beside the date, or after the reason when opening a locked period asks for one
    const saveButton = <Button type="submit" disabled={pending || (to || null) === lockDate}>{pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Lock className="mr-1.5 h-4 w-4" aria-hidden="true" />} Save</Button>
    return (
        <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault()
            if (await confirmAction({ title: opening ? "Open a locked period?" : "Lock the books?", description: opening ? "Documents dated in the reopened days can be changed again until you lock it again." : "Nothing dated on or before this day can be changed until an admin unlocks it.", confirmLabel: opening ? "Open it" : "Lock" }))
                save(to || null)
        }}>
            <div className="flex flex-wrap items-end gap-3">
                <div className="grid gap-1.5">
                    <Label htmlFor="lock-date">Lock up to and including</Label>
                    <Input id="lock-date" type="date" max={dayBefore(today)} value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
                {!opening && saveButton}
                {lockDate && <Button type="button" variant="ghost" size="sm" onClick={() => setTo("")}>Remove the lock</Button>}
            </div>
            {opening && (
                <div className="grid max-w-xl gap-1.5">
                    <Label htmlFor="lock-reason">Why the locked period is being opened</Label>
                    <Input id="lock-reason" value={reason} maxLength={500} required onChange={(e) => setReason(e.target.value)} placeholder="Enter the reason (kept in the activity log)" />
                </div>
            )}
            {opening && saveButton}
        </form>
    )
}
