"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { addReviewees, advanceCycle } from "@/app/actions/hr/performance"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

export function AdvanceCycle({ id, next, label }: { id: string; next: string; label: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    return (
        <Button size="sm" disabled={pending} onClick={async () => {
            if (!(await confirmAction(next === "COMPLETED" ? "Complete this cycle? Its reviews and goals can't be changed afterwards." : `Move this cycle to ${label}?`))) return
            start(async () => {
                try {
                    unwrap(await advanceCycle(id))
                    toast.success(`Cycle is now ${label.toLowerCase()}`)
                    router.refresh()
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>Move to {label}</Button>
    )
}

/** Add people to the cycle (one review each; their reporting manager reviews) */
export function AddPeople({ cycleId, people }: { cycleId: string; people: { id: string; name: string; number: string }[] }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [picked, setPicked] = useState<string[]>([])
    return (
        <form className="space-y-3 rounded-lg border bg-card p-4" onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
                try {
                    const { added } = unwrap(await addReviewees(cycleId, picked))
                    toast.success(`${added} added. They can write their self-review in the Employee Portal.`)
                    setPicked([])
                    router.refresh()
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <fieldset className="space-y-2">
                <legend className="text-base font-semibold">Add people</legend>
                <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={picked.length === people.length} onChange={(e) => setPicked(e.target.checked ? people.map((p) => p.id) : [])} />
                    Everyone not in the cycle yet ({people.length})
                </label>
                <div className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                    {people.map((p) => (
                        <label key={p.id} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted/50">
                            <input type="checkbox" className="h-4 w-4 accent-primary" checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />
                            {p.name} <span className="text-xs text-muted-foreground">{p.number}</span>
                        </label>
                    ))}
                </div>
            </fieldset>
            <Button type="submit" disabled={pending || picked.length === 0}>Add {picked.length || ""} to the cycle</Button>
        </form>
    )
}
