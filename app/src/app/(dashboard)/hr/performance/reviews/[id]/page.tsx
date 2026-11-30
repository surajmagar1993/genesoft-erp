import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { getReview } from "@/app/actions/hr/performance"
import { Button } from "@/components/ui/button"
import { canManageHR } from "../../../settings/leave-types/can-manage"
import { ReviewSummary } from "../../review-summary"
import { AddGoal, ManagerReviewForm } from "./review-forms"

export const dynamic = "force-dynamic"
export const metadata = { title: "Performance Review | Genesoft ERP" }

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const [r, canEdit] = await Promise.all([getReview(id), canManageHR()])
    if (!r) notFound()
    const open = r.status !== "COMPLETED" && r.cycle.status !== "COMPLETED"
    const weightLeft = 100 - r.goals.filter((g) => g.status !== "CANCELLED").reduce((a, g) => a + g.weightage, 0)
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to the cycle"><Link href={`/hr/performance/cycles/${r.cycle.id}`}><ArrowLeft className="h-4 w-4" /></Link></Button>
                <div>
                    <h1 className="text-xl font-semibold">{r.employee}</h1>
                    <p className="text-xs text-muted-foreground">{r.number} · {r.code}</p>
                </div>
            </div>
            <ReviewSummary r={r} />
            {canEdit && open && weightLeft > 0 && <AddGoal employeeId={r.employeeId} cycleId={r.cycle.id} weightLeft={weightLeft} />}
            {canEdit && open && <ManagerReviewForm reviewId={r.id} hasSelfReview={r.selfRating !== null} />}
        </div>
    )
}
