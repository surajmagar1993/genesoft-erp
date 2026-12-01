import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { getTenantManagerId } from "@/lib/get-tenant-id"
import { listLetterTemplates } from "@/app/actions/hr/letters"
import { isUuid } from "@/lib/utils"
import { PlanGate } from "@/components/auth/plan-gate"
import { Button } from "@/components/ui/button"
import { canManageHR } from "../../../../settings/leave-types/can-manage"
import { IssueLetterForm } from "@/components/hr/issue-letter-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Issue a letter | Genesoft ERP" }

/** Full HR: pick a template, check the filled fields, issue (then print) */
export default async function IssueLetterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ template?: string; request?: string }> }) {
    const [{ id }, { template, request }] = await Promise.all([params, searchParams])
    if (!isUuid(id) || !(await canManageHR())) notFound()
    const tenantId = await getTenantManagerId("hr")
    const e = await prisma.employee.findFirst({ where: { id, tenantId }, select: { id: true, displayName: true } })
    if (!e) notFound()
    // Answering a letter request: show what was asked for
    const req = request && isUuid(request) ? await prisma.letterRequest.findFirst({ where: { id: request, tenantId, employeeId: e.id, status: "PENDING" }, select: { id: true, purpose: true, kind: true } }) : null
    const res = await listLetterTemplates()
    // Answering a request: only templates of the kind asked for (or "other")
    const templates = (res.success ? res.data : []).filter((t) => !req || t.kind === req.kind || t.kind === "OTHER").map((t) => ({ id: t.id, title: t.title, kindLabel: t.kindLabel, body: t.body }))
    return (
        <PlanGate feature="lifecycle">
            <div className="mx-auto max-w-5xl space-y-4">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label={`Back to ${e.displayName}`}><Link href={`/hr/employees/${e.id}`}><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <h1 className="text-xl font-semibold">Issue a letter <span className="font-normal text-muted-foreground">· {e.displayName}</span></h1>
                </div>
                {req && <p className="rounded-lg border bg-muted/40 p-3 text-sm">Answering a request: <span className="font-medium">{req.purpose}</span>. Issuing marks it done and the employee sees the letter in My Space.</p>}
                {templates.length === 0 ? (
                    <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">{req ? "No template of the kind asked for yet." : "No letter templates yet."} <Link href="/hr/settings/letters" className="font-medium text-primary underline-offset-4 hover:underline">Add them in HR settings</Link> first.</p>
                ) : (
                    <IssueLetterForm to={{ kind: "employee", id: e.id }} requestId={req?.id ?? null} templates={templates} initialTemplate={templates.some((t) => t.id === template) ? template! : templates[0].id} />
                )}
            </div>
        </PlanGate>
    )
}
