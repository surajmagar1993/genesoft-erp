"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { saveGoal, saveManagerReview } from "@/app/actions/hr/performance"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

export function AddGoal({ employeeId, cycleId, weightLeft }: { employeeId: string; cycleId: string; weightLeft: number }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const empty = { title: "", targetMetric: "", weightage: String(weightLeft), dueDate: "" }
    const [f, setF] = useState(empty)
    return (
        <form aria-labelledby="ag-h" className="space-y-3 rounded-lg border bg-card p-4" onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
                try {
                    unwrap(await saveGoal({ employeeId, cycleId, title: f.title, targetMetric: f.targetMetric, weightage: Number(f.weightage), dueDate: f.dueDate || undefined }))
                    toast.success("Goal added")
                    setF({ ...empty, weightage: "" })
                    router.refresh()
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <h2 id="ag-h" className="text-base font-semibold">Add a goal <span className="text-sm font-normal text-muted-foreground">({weightLeft} weight left of 100)</span></h2>
            <div className="space-y-1"><Label htmlFor="g-title">Goal</Label><Input id="g-title" required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="What should be achieved" /></div>
            <div className="grid gap-3 sm:grid-cols-[1fr_7rem_10rem]">
                <div className="space-y-1"><Label htmlFor="g-target">Target</Label><Input id="g-target" maxLength={200} value={f.targetMetric} onChange={(e) => setF({ ...f, targetMetric: e.target.value })} placeholder="How it's measured (optional)" /></div>
                <div className="space-y-1"><Label htmlFor="g-weight">Weight</Label><Input id="g-weight" type="number" required min={1} max={weightLeft} step={1} value={f.weightage} onChange={(e) => setF({ ...f, weightage: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="g-due">Due</Label><Input id="g-due" type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></div>
            </div>
            <div className="flex justify-end"><Button type="submit" disabled={pending}>Add goal</Button></div>
        </form>
    )
}

export function ManagerReviewForm({ reviewId, hasSelfReview }: { reviewId: string; hasSelfReview: boolean }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [f, setF] = useState({ managerRating: "", finalRating: "", managerFeedback: "", strengths: "", areasOfImprovement: "", promotionRecommended: false })
    return (
        <form aria-labelledby="mr-h" className="space-y-3 rounded-lg border bg-card p-4" onSubmit={async (e) => {
            e.preventDefault()
            if (!hasSelfReview && !(await confirmAction("The self-review hasn't been written yet. Complete the review without it?"))) return
            start(async () => {
                try {
                    unwrap(await saveManagerReview(reviewId, { ...f, managerRating: Number(f.managerRating), finalRating: Number(f.finalRating) }))
                    toast.success("Review completed")
                    router.refresh()
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <h2 id="mr-h" className="text-base font-semibold">Reviewer&apos;s evaluation</h2>
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="mr-rating">Reviewer rating (1–5)</Label><Input id="mr-rating" type="number" required min={1} max={5} step={0.5} value={f.managerRating} onChange={(e) => setF({ ...f, managerRating: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="mr-final">Final rating (1–5)</Label><Input id="mr-final" type="number" required min={1} max={5} step={0.5} value={f.finalRating} onChange={(e) => setF({ ...f, finalRating: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><Label htmlFor="mr-fb">Feedback</Label><Textarea id="mr-fb" required rows={4} maxLength={4000} value={f.managerFeedback} onChange={(e) => setF({ ...f, managerFeedback: e.target.value })} placeholder="How the period went" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="mr-str">Strengths</Label><Textarea id="mr-str" rows={2} maxLength={2000} value={f.strengths} onChange={(e) => setF({ ...f, strengths: e.target.value })} placeholder="Optional" /></div>
                <div className="space-y-1"><Label htmlFor="mr-imp">To work on</Label><Textarea id="mr-imp" rows={2} maxLength={2000} value={f.areasOfImprovement} onChange={(e) => setF({ ...f, areasOfImprovement: e.target.value })} placeholder="Optional" /></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={f.promotionRecommended} onChange={(e) => setF({ ...f, promotionRecommended: e.target.checked })} /> Recommend for promotion</label>
            <div className="flex justify-end"><Button type="submit" disabled={pending}>Complete review</Button></div>
        </form>
    )
}
