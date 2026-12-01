import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { getCandidate } from "@/app/actions/recruitment"
import { Button } from "@/components/ui/button"
import { formatDocDate } from "../../../../sales/invoices/invoice-status"
import { canManageHR } from "../../../settings/leave-types/can-manage"
import { EmployeeLettersCard } from "@/components/hr/employee-letters-card"
import { planIncludes } from "@/lib/plan-check"
import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { INTERVIEW_LABEL, RECOMMENDATION_LABEL, STAGE_LABEL } from "../../labels"
import { CvButton, DeleteCandidate, HireForm, MoveStage, RecordInterview, ScheduleInterview } from "./candidate-actions"

export const dynamic = "force-dynamic"
export const metadata = { title: "Candidate | Genesoft ERP" }

export default async function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const [d, isManager, lifecycle] = await Promise.all([getCandidate(id), canManageHR(), planIncludes("lifecycle")])
    // Letters already issued stay reachable after the stage moves on (offer declined)
    const hasLetters = d && isManager && lifecycle ? (await prisma.employeeLetter.count({ where: { applicantId: d.candidate.id, tenantId: await getTenantId() } })) > 0 : false
    if (!d) notFound()
    const c = d.candidate
    const running = c.stage !== "HIRED" && c.stage !== "REJECTED"
    const row = (k: string, v: React.ReactNode) => (v === null || v === undefined || v === "" ? null : <div className="flex justify-between gap-3 py-1"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v}</dd></div>)
    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to the job"><Link href={`/hr/recruitment/jobs/${d.job.id}`}><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <div>
                        <h1 className="text-xl font-semibold">{c.name}</h1>
                        <p className="text-sm text-muted-foreground">{c.number} · {d.job.title} · <span className="font-medium text-foreground">{STAGE_LABEL[c.stage]}</span>{c.rating ? ` · ${c.rating}/5` : ""}</p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    {c.hasCv && <CvButton id={c.id} />}
                    {isManager && !c.employee && <DeleteCandidate id={c.id} name={c.name} jobId={d.job.id} />}
                </div>
            </div>

            {c.employee && (
                <p className="rounded-lg border border-emerald-600/40 bg-emerald-600/10 p-3 text-sm">Hired{c.hiredDate ? ` from ${formatDocDate(c.hiredDate)}` : ""} as <Link href={`/hr/employees/${c.employee.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{c.employee.name}</Link>.</p>
            )}
            {c.stage === "REJECTED" && c.rejectionReason && <p className="rounded-lg border bg-muted/40 p-3 text-sm">Not going ahead: {c.rejectionReason}</p>}

            <div className="grid gap-4 md:grid-cols-2">
                <section aria-labelledby="cd-h" className="rounded-lg border bg-card p-4">
                    <h2 id="cd-h" className="text-sm font-semibold">Details</h2>
                    <dl className="mt-2 divide-y text-sm">
                        {row("Email", <a href={`mailto:${c.email}`} className="text-primary underline-offset-4 hover:underline">{c.email}</a>)}
                        {row("Phone", c.phone)}
                        {row("Now", [c.role, c.company].filter(Boolean).join(" at ") || null)}
                        {row("Experience", c.experienceYears !== null ? `${c.experienceYears} years` : null)}
                        {row("Notice period", c.noticePeriodDays !== null ? `${c.noticePeriodDays} days` : null)}
                        {row("Current salary", c.currentSalary !== null ? `${d.job.currencyCode} ${c.currentSalary.toLocaleString()}` : null)}
                        {row("Expected salary", c.expectedSalary !== null ? `${d.job.currencyCode} ${c.expectedSalary.toLocaleString()}` : null)}
                        {row("Portfolio", c.portfolioUrl ? <a href={c.portfolioUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-primary underline-offset-4 hover:underline">{c.portfolioUrl}</a> : null)}
                        {row("Applied", formatDocDate(c.applied))}
                    </dl>
                    {c.notes && <p className="mt-2 whitespace-pre-wrap text-sm">{c.notes}</p>}
                </section>
                {c.next.length > 0 && <MoveStage key={c.stage} id={c.id} stage={c.stage} next={c.next} rating={c.rating} />}
            </div>

            <section aria-labelledby="iv-h" className="space-y-3 rounded-lg border bg-card p-4">
                <h2 id="iv-h" className="text-sm font-semibold">Interviews</h2>
                {d.interviews.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
                    <ul className="divide-y text-sm">
                        {d.interviews.map((i) => (
                            <li key={i.id} className="space-y-1 py-2">
                                <p><span className="font-medium">{i.round}</span> · {i.when} · {i.minutes} min{i.interviewer ? ` · ${i.interviewer}` : ""} · {INTERVIEW_LABEL[i.status]}{i.rating ? ` · ${i.rating}/5` : ""}{i.recommendation ? ` · ${RECOMMENDATION_LABEL[i.recommendation]}` : ""}</p>
                                {i.link && <a href={i.link} target="_blank" rel="noopener noreferrer" className="break-all text-xs text-primary underline-offset-4 hover:underline">{i.link}</a>}
                                {i.feedback && <p className="whitespace-pre-wrap text-muted-foreground">{i.feedback}</p>}
                                {i.status === "SCHEDULED" && <RecordInterview id={i.id} round={i.round} />}
                            </li>
                        ))}
                    </ul>
                )}
                {running && <ScheduleInterview candidateId={c.id} interviewers={d.interviewers} />}
            </section>

            {isManager && lifecycle && !c.employee && (c.stage === "OFFERED" || hasLetters) && <EmployeeLettersCard candidateId={c.id} manager canIssue={c.stage === "OFFERED"} />}
            {c.stage === "OFFERED" && isManager && <HireForm id={c.id} name={c.name} email={c.email} currency={d.job.currencyCode} />}
        </div>
    )
}
