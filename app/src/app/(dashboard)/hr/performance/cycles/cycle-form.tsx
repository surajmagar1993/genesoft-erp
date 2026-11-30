"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import { saveCycle } from "@/app/actions/hr/performance"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

export function CycleForm({ cycle }: { cycle: { id: string; title: string; startDate: string; endDate: string; description: string | null } | null }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [f, setF] = useState({ title: cycle?.title ?? "", startDate: cycle?.startDate ?? "", endDate: cycle?.endDate ?? "", description: cycle?.description ?? "" })
    const back = cycle ? `/hr/performance/cycles/${cycle.id}` : "/hr/performance"
    return (
        <form className="mx-auto max-w-2xl space-y-4" onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
                try {
                    const { id } = unwrap(await saveCycle({ id: cycle?.id, ...f }))
                    toast.success(cycle ? "Cycle saved" : "Cycle added. Add people to it next.")
                    router.push(`/hr/performance/cycles/${id}`)
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back"><Link href={back}><ArrowLeft className="h-4 w-4" /></Link></Button>
                <h1 className="text-xl font-semibold">{cycle ? `Edit ${cycle.title}` : "New review cycle"}</h1>
            </div>
            <fieldset disabled={pending} className="space-y-4 rounded-lg border bg-card p-4">
                <div className="space-y-1">
                    <Label htmlFor="cy-title">Title</Label>
                    <Input id="cy-title" required maxLength={100} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Name of the review cycle" />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1"><Label htmlFor="cy-start">From</Label><Input id="cy-start" type="date" required value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></div>
                    <div className="space-y-1"><Label htmlFor="cy-end">To</Label><Input id="cy-end" type="date" required value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></div>
                </div>
                <div className="space-y-1">
                    <Label htmlFor="cy-desc">Notes for reviewers</Label>
                    <Textarea id="cy-desc" maxLength={1000} rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What this cycle looks at (optional)" />
                </div>
            </fieldset>
            <div className="flex justify-end"><Button type="submit" disabled={pending}>{cycle ? "Save" : "Add cycle"}</Button></div>
        </form>
    )
}
