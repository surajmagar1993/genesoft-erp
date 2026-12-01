"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { deleteRecurringPurchase, setRecurringPurchaseStatus } from "@/app/actions/finance/recurring-purchases"
import { unwrap } from "@/lib/action-result"
import { confirmAction } from "@/components/confirm-dialog"
import { RequireRole } from "@/components/auth/role-context"
import { Button } from "@/components/ui/button"

/** Pause / resume / stop (Finance EDIT) and delete (Finance FULL) */
export function ScheduleActions({ id, name, status }: { id: string; name: string; status: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const run = (work: () => Promise<unknown>, ok: string) => start(async () => {
        try {
            await work()
            toast.success(ok)
            router.refresh()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "That didn't work")
        }
    })
    const stop = async () => {
        if (await confirmAction({ title: `Stop "${name}"?`, description: "No more drafts are made. Drafts already made stay.", confirmLabel: "Stop" })) run(async () => unwrap(await setRecurringPurchaseStatus(id, "STOPPED")), "Stopped")
    }
    const remove = async () => {
        if (await confirmAction({ title: `Delete "${name}"?`, description: "The schedule goes; drafts already made stay.", confirmLabel: "Delete", destructive: true })) run(async () => unwrap(await deleteRecurringPurchase(id)), "Deleted")
    }
    return (
        <div className="flex flex-wrap justify-end gap-1">
            <RequireRole min="USER">
                {status === "ACTIVE" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(async () => unwrap(await setRecurringPurchaseStatus(id, "PAUSED")), "Paused")}>Pause</Button>}
                {status === "PAUSED" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(async () => unwrap(await setRecurringPurchaseStatus(id, "ACTIVE")), "Resumed")}>Resume</Button>}
                {status !== "STOPPED" && <Button size="sm" variant="ghost" disabled={pending} onClick={stop}>Stop</Button>}
            </RequireRole>
            <RequireRole min="MANAGER"><Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={remove}>Delete</Button></RequireRole>
        </div>
    )
}
