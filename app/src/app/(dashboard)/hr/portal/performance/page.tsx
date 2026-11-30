import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { getMyPerformance } from "@/app/actions/hr/performance"
import { Button } from "@/components/ui/button"
import { ReviewSummary } from "../../performance/review-summary"
import { GoalProgress, SelfReviewForm } from "./self-forms"

export const dynamic = "force-dynamic"
export const metadata = { title: "My Reviews and Goals | Genesoft ERP" }

/** The employee's own reviews: goals with progress, the self-review to write, and finished reviews */
export default async function MyPerformancePage() {
    const me = await getMyPerformance()
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to the portal"><Link href="/hr/portal"><ArrowLeft className="h-4 w-4" /></Link></Button>
                <h1 className="text-xl font-semibold">My reviews and goals</h1>
            </div>
            {!me ? (
                <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Your login isn&apos;t linked to an employee record yet. Ask HR to link it.</p>
            ) : me.reviews.length === 0 ? (
                <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">You&apos;re not in a review cycle yet.</p>
            ) : (
                me.reviews.map((r) => {
                    const open = r.status !== "COMPLETED" && r.cycle.status !== "COMPLETED"
                    return (
                        <section key={r.id} aria-label={r.cycle.title} className="space-y-3">
                            <h2 className="text-base font-semibold">{r.cycle.title}</h2>
                            <ReviewSummary r={r} goalAction={open ? (g) => (g.status === "CANCELLED" ? null : <GoalProgress goalId={g.id} progress={g.progress} title={g.title} />) : undefined} />
                            {r.status === "SELF_REVIEW" && r.cycle.status !== "COMPLETED" && <SelfReviewForm reviewId={r.id} />}
                        </section>
                    )
                })
            )}
        </div>
    )
}
