import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { getTenantManagerId } from "@/lib/get-tenant-id"
import { listLetterTemplates } from "@/app/actions/hr/letters"
import { isUuid } from "@/lib/utils"
import { PlanGate } from "@/components/auth/plan-gate"
import { Button } from "@/components/ui/button"
import { IssueLetterForm } from "@/components/hr/issue-letter-form"
import { canManageHR } from "../../../../../settings/leave-types/can-manage"

export const dynamic = "force-dynamic"
export const metadata = { title: "Issue an offer letter | Genesoft ERP" }

/** Full HR: a letter (usually the offer) to a candidate at the Offered stage; it moves to their employee record on hire */
export default async function CandidateLetterPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!isUuid(id) || !(await canManageHR())) notFound()
    const tenantId = await getTenantManagerId("hr")
    const a = await prisma.jobApplicant.findFirst({ where: { id, tenantId }, select: { id: true, fullName: true, stage: true } })
    if (!a) notFound()
    const res = await listLetterTemplates()
    const all = res.success ? res.data.map((t) => ({ id: t.id, title: t.title, kindLabel: t.kindLabel, body: t.body, kind: t.kind })) : []
    // Offer letters first
    const templates = [...all.filter((t) => t.kind === "OFFER"), ...all.filter((t) => t.kind !== "OFFER")]
    return (
        <PlanGate feature="lifecycle">
            <div className="mx-auto max-w-5xl space-y-4">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label={`Back to ${a.fullName}`}><Link href={`/hr/recruitment/candidates/${a.id}`}><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <h1 className="text-xl font-semibold">Issue a letter <span className="font-normal text-muted-foreground">· {a.fullName}</span></h1>
                </div>
                {a.stage !== "OFFERED" ? (
                    <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Move the candidate to Offered first.</p>
                ) : templates.length === 0 ? (
                    <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No letter templates yet. <Link href="/hr/settings/letters" className="font-medium text-primary underline-offset-4 hover:underline">Add them in HR settings</Link> first.</p>
                ) : (
                    <IssueLetterForm to={{ kind: "candidate", id: a.id }} templates={templates} initialTemplate={templates[0].id} />
                )}
            </div>
        </PlanGate>
    )
}
