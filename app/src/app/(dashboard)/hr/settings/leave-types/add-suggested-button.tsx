"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { addSuggestedLeaveTypes } from "@/app/actions/hr/leave-types"
import { Button } from "@/components/ui/button"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

/** Adds the suggested starter types for the business's country (names only; the business sets allowances) */
export function AddSuggestedButton() {
    const [pending, start] = useTransition()
    const router = useRouter()
    return (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => {
            try {
                const { added } = unwrap(await addSuggestedLeaveTypes())
                toast.success(added ? `${added} leave type${added === 1 ? "" : "s"} added. Set their allowances next.` : "You already have all the suggested types.")
                router.refresh()
            } catch (err) {
                toast.error(errorMessage(err))
            }
        })}>
            Add suggested types
        </Button>
    )
}
