"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { decideCompOff } from "@/app/actions/hr/comp-off"
import { Button } from "@/components/ui/button"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

export function DecideButtons({ id, name }: { id: string; name: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const decide = (approve: boolean) => start(async () => {
        try {
            unwrap(await decideCompOff(id, approve))
            toast.success(approve ? `Approved: the days are added to ${name}'s balance` : "Rejected")
            router.refresh()
        } catch (err) {
            toast.error(errorMessage(err))
        }
    })
    return (
        <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => decide(false)} aria-label={`Reject ${name}'s comp-off`}>Reject</Button>
            <Button size="sm" disabled={pending} onClick={() => decide(true)} aria-label={`Approve ${name}'s comp-off`}>Approve</Button>
        </div>
    )
}
