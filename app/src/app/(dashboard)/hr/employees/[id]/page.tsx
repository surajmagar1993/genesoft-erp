import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Pencil } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { getTenantId, hasModuleAccess } from "@/lib/get-tenant-id"
import { getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"
import { isUuid } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { EmployeeFilesCard } from "@/components/hr/employee-files-card"
import { EmployeeLettersCard } from "@/components/hr/employee-letters-card"
import { SalaryCard } from "@/components/hr/salary-card"
import { ChecklistCard } from "@/components/hr/checklist-card"
import { OffboardingSection } from "@/components/hr/exit-card"
import { businessToday } from "@/lib/attendance"
import { formatDocDate } from "../../../sales/invoices/invoice-status"
import { canManageHR } from "../../settings/leave-types/can-manage"

export const dynamic = "force-dynamic"
export const metadata = { title: "Employee | Genesoft ERP" }

const STATUS: Record<string, string> = { ACTIVE: "Active", ON_LEAVE: "On leave", PROBATION: "Probation", RESIGNED: "Resigned", TERMINATED: "Terminated" }

/** One employee: work details, then the lifecycle parts (Phase 5) for Full HR */
export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!isUuid(id)) notFound()
    const tenantId = await getTenantId("hr")
    const [e, manager, canEdit, plan, config, letterTemplates, checklistTemplates, { today }] = await Promise.all([
        prisma.employee.findFirst({
            where: { id, tenantId },
            select: { id: true, displayName: true, employeeNumber: true, email: true, status: true, joiningDate: true, exitDate: true, employmentType: true, department: { select: { name: true } }, designation: { select: { title: true } }, manager: { select: { id: true, displayName: true } } },
        }),
        canManageHR(),
        hasModuleAccess("hr", "EDIT"),
        getEffectivePlan(tenantId),
        getPlanConfig(),
        prisma.letterTemplate.findMany({ where: { tenantId, kind: { in: ["SALARY_REVISION", "RELIEVING", "EXPERIENCE"] } }, orderBy: { createdAt: "asc" }, select: { id: true, kind: true } }),
        prisma.checklistTemplate.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, kind: true, name: true } }),
        businessToday(tenantId),
    ])
    if (!e) notFound()
    const letterOf = (kind: string) => letterTemplates.find((t) => t.kind === kind)?.id ?? null
    const lifecycle = planAllows(config, plan.tier, "hr") && planAllows(config, plan.tier, "lifecycle")
    const row = (k: string, v: React.ReactNode) => (v ? <div className="flex justify-between gap-3 py-1"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v}</dd></div> : null)
    return (
        <div className="mx-auto max-w-6xl space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to employees"><Link href="/hr"><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <div>
                        <h1 className="text-xl font-semibold">{e.displayName}</h1>
                        <p className="text-sm text-muted-foreground">{e.employeeNumber}{e.designation ? ` · ${e.designation.title}` : ""} · <span className="font-medium text-foreground">{STATUS[e.status] ?? e.status}</span></p>
                    </div>
                </div>
                {canEdit && <Button asChild size="sm" variant="outline"><Link href={`/hr/employees/${e.id}/edit`}><Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" /> Edit</Link></Button>}
            </div>

            <section aria-labelledby="work-details" className="rounded-lg border bg-card p-4">
                <h2 id="work-details" className="mb-2 text-sm font-semibold">Work details</h2>
                <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
                    {row("Work email", e.email)}
                    {row("Department", e.department?.name)}
                    {row("Reports to", e.manager ? <Link href={`/hr/employees/${e.manager.id}`} className="text-primary underline-offset-4 hover:underline">{e.manager.displayName}</Link> : null)}
                    {row("Employment", e.employmentType.replace("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()))}
                    {row("Joined", formatDocDate(e.joiningDate.toISOString()))}
                    {row("Last working day", e.exitDate ? formatDocDate(e.exitDate.toISOString()) : null)}
                </dl>
            </section>

            {manager && lifecycle && (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                    <ChecklistCard employeeId={e.id} kind="ONBOARDING" hr templates={checklistTemplates.filter((t) => t.kind === "ONBOARDING")} defaultStart={e.joiningDate.toISOString().slice(0, 10)} today={today} />
                    <SalaryCard employeeId={e.id} revisionLetterTemplateId={letterOf("SALARY_REVISION")} />
                    <EmployeeLettersCard employeeId={e.id} manager />
                    <OffboardingSection employeeId={e.id} employeeName={e.displayName} hasLeft={e.status === "RESIGNED" || e.status === "TERMINATED"} today={today} templates={checklistTemplates.filter((t) => t.kind === "OFFBOARDING")} letterTemplates={{ relieving: letterOf("RELIEVING"), experience: letterOf("EXPERIENCE") }} />
                    <EmployeeFilesCard employeeId={e.id} manager />
                </div>
            )}
        </div>
    )
}
