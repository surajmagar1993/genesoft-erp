import type { ReviewDetail } from "@/app/actions/hr/performance"
import { formatDocDate } from "../../sales/invoices/invoice-status"
import { GOAL_LABEL, REVIEW_LABEL } from "./labels"

/** A review's goals, self-review and (once done) the reviewer's evaluation, read-only (HR and the Employee Portal) */
export function ReviewSummary({ r, goalAction }: { r: ReviewDetail; goalAction?: (g: ReviewDetail["goals"][number]) => React.ReactNode }) {
    return (
        <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{r.cycle.title} · {formatDocDate(r.cycle.startDate)} – {formatDocDate(r.cycle.endDate)} · {REVIEW_LABEL[r.status] ?? r.status}{r.reviewer ? ` · reviewer ${r.reviewer}` : ""}</p>
            <section aria-labelledby={`goals-${r.id}`} className="rounded-lg border bg-card p-4">
                <h3 id={`goals-${r.id}`} className="text-sm font-semibold">Goals{r.goalsProgress !== null && <span className="ml-2 font-normal text-muted-foreground">{r.goalsProgress}% done, weighted</span>}</h3>
                {r.goals.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No goals set for this cycle.</p> : (
                    <ul className="mt-2 divide-y">
                        {r.goals.map((g) => (
                            <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                                <span className="min-w-0">
                                    <span className="font-medium">{g.title}</span> <span className="text-xs text-muted-foreground">weight {g.weightage}{g.dueDate ? ` · due ${formatDocDate(g.dueDate)}` : ""}</span>
                                    {g.targetMetric && <span className="block text-xs text-muted-foreground">Target: {g.targetMetric}</span>}
                                </span>
                                <span className="flex items-center gap-3">
                                    <span className="tabular-nums">{g.progress}% <span className="text-xs text-muted-foreground">{GOAL_LABEL[g.status]}</span></span>
                                    {goalAction?.(g)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            <section aria-labelledby={`self-${r.id}`} className="rounded-lg border bg-card p-4">
                <h3 id={`self-${r.id}`} className="text-sm font-semibold">Self-review{r.selfRating !== null && <span className="ml-2 font-normal">rating {r.selfRating} / 5</span>}</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm">{r.selfFeedback ?? <span className="text-muted-foreground">Not written yet.</span>}</p>
            </section>
            {r.status === "COMPLETED" && (
                <section aria-labelledby={`mgr-${r.id}`} className="rounded-lg border bg-card p-4">
                    <h3 id={`mgr-${r.id}`} className="text-sm font-semibold">Review <span className="ml-2 font-normal">final rating {r.finalRating} / 5 (reviewer {r.managerRating}){r.promotionRecommended ? " · promotion recommended" : ""}</span></h3>
                    <p className="mt-1 whitespace-pre-wrap text-sm">{r.managerFeedback}</p>
                    {r.strengths && <p className="mt-2 text-sm"><span className="font-medium">Strengths:</span> {r.strengths}</p>}
                    {r.areasOfImprovement && <p className="mt-1 text-sm"><span className="font-medium">To work on:</span> {r.areasOfImprovement}</p>}
                    {r.completedAt && <p className="mt-2 text-xs text-muted-foreground">Completed {formatDocDate(r.completedAt)}</p>}
                </section>
            )}
        </div>
    )
}
