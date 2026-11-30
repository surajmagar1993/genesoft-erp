import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Pencil, UserPlus } from "lucide-react"
import { getJob } from "@/app/actions/recruitment"
import { Button } from "@/components/ui/button"
import { formatDocDate } from "../../../../sales/invoices/invoice-status"
import { JOB_LABEL, STAGE_LABEL, STAGE_ORDER, TYPE_LABEL } from "../../labels"

export const dynamic = "force-dynamic"
export const metadata = { title: "Job Opening | Genesoft ERP" }

/** A job and its candidates, grouped by stage */
export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const d = await getJob(id)
    if (!d) notFound()
    const j = d.job
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to recruitment"><Link href="/hr/recruitment"><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <div>
                        <h1 className="text-xl font-semibold">{j.title}</h1>
                        <p className="text-sm text-muted-foreground">{j.code} · {JOB_LABEL[j.status]} · {TYPE_LABEL[j.employmentType]} · {j.location} · {j.positions} opening{j.positions === 1 ? "" : "s"}{j.department ? ` · ${j.department}` : ""}{j.targetDate ? ` · hire by ${formatDocDate(j.targetDate)}` : ""}</p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button asChild size="sm" variant="outline"><Link href={`/hr/recruitment/jobs/${j.id}/edit`}><Pencil className="mr-1 h-4 w-4" aria-hidden="true" /> Edit</Link></Button>
                    {j.status !== "CLOSED" && <Button asChild size="sm"><Link href={`/hr/recruitment/jobs/${j.id}/candidates/new`}><UserPlus className="mr-1 h-4 w-4" aria-hidden="true" /> Add candidate</Link></Button>}
                </div>
            </div>
            {d.candidates.length === 0 ? (
                <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No candidates yet.</p>
            ) : (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {STAGE_ORDER.map((stage) => {
                        const list = d.candidates.filter((c) => c.stage === stage)
                        if (!list.length) return null
                        return (
                            <section key={stage} aria-labelledby={`st-${stage}`} className="rounded-lg border bg-card p-3">
                                <h2 id={`st-${stage}`} className="text-sm font-semibold">{STAGE_LABEL[stage]} <span className="font-normal text-muted-foreground">· {list.length}</span></h2>
                                <ul className="mt-2 divide-y text-sm">
                                    {list.map((c) => (
                                        <li key={c.id} className="py-2">
                                            <Link href={`/hr/recruitment/candidates/${c.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{c.name}</Link>
                                            <span className="block text-xs text-muted-foreground">{c.role ?? c.email} · applied {formatDocDate(c.applied)}{c.rating ? ` · ${c.rating}/5` : ""}</span>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )
                    })}
                </div>
            )}
            {(j.description || j.requirements) && (
                <section aria-labelledby="about-h" className="rounded-lg border bg-card p-4 text-sm">
                    <h2 id="about-h" className="font-semibold">About the role</h2>
                    {j.description && <p className="mt-1 whitespace-pre-wrap">{j.description}</p>}
                    {j.requirements && <><h3 className="mt-3 font-semibold">Requirements</h3><p className="mt-1 whitespace-pre-wrap">{j.requirements}</p></>}
                </section>
            )}
        </div>
    )
}
