"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { submitSelfReview, updateGoalProgress } from "@/app/actions/hr/performance"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

export function GoalProgress({ goalId, progress, title }: { goalId: string; progress: number; title: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [v, setV] = useState(String(progress))
    return (
        <form className="flex items-center gap-1" onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
                try {
                    unwrap(await updateGoalProgress(goalId, Number(v)))
                    toast.success("Progress saved")
                    router.refresh()
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <Input type="number" min={0} max={100} step={5} value={v} onChange={(e) => setV(e.target.value)} className="h-8 w-20" aria-label={`Progress on ${title} (%)`} />
            <Button type="submit" size="sm" variant="outline" className="h-8" disabled={pending || v === String(progress)}>Save</Button>
        </form>
    )
}

export function SelfReviewForm({ reviewId }: { reviewId: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [f, setF] = useState({ selfRating: "", selfFeedback: "" })
    return (
        <form aria-labelledby={`sr-${reviewId}`} className="space-y-3 rounded-lg border bg-card p-4" onSubmit={async (e) => {
            e.preventDefault()
            if (!(await confirmAction("Send your self-review? You can't change it afterwards."))) return
            start(async () => {
                try {
                    unwrap(await submitSelfReview(reviewId, { selfRating: Number(f.selfRating), selfFeedback: f.selfFeedback }))
                    toast.success("Self-review sent to your reviewer")
                    router.refresh()
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <h3 id={`sr-${reviewId}`} className="text-sm font-semibold">Your self-review</h3>
            <div className="space-y-1 sm:w-48">
                <Label htmlFor={`srr-${reviewId}`}>Your rating (1–5)</Label>
                <Input id={`srr-${reviewId}`} type="number" required min={1} max={5} step={0.5} value={f.selfRating} onChange={(e) => setF({ ...f, selfRating: e.target.value })} />
            </div>
            <div className="space-y-1">
                <Label htmlFor={`srf-${reviewId}`}>How did the period go?</Label>
                <Textarea id={`srf-${reviewId}`} required rows={5} maxLength={4000} value={f.selfFeedback} onChange={(e) => setF({ ...f, selfFeedback: e.target.value })} placeholder="What you achieved, what was hard, what you'd like to do next" />
            </div>
            <div className="flex justify-end"><Button type="submit" disabled={pending}>Send self-review</Button></div>
        </form>
    )
}
