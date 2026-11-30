"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { decideAttendanceCorrection } from "@/app/actions/hr/attendance"
import { Button } from "@/components/ui/button"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

export function DecideCorrection({ id, name }: { id: string; name: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const decide = (approve: boolean) => start(async () => {
        try {
            unwrap(await decideAttendanceCorrection(id, approve))
            toast.success(approve ? `Approved: ${name}'s day is updated` : "Rejected")
            router.refresh()
        } catch (err) {
            toast.error(errorMessage(err))
        }
    })
    return (
        <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => decide(false)} aria-label={`Reject ${name}'s correction`}>Reject</Button>
            <Button size="sm" disabled={pending} onClick={() => decide(true)} aria-label={`Approve ${name}'s correction`}>Approve</Button>
        </div>
    )
}
