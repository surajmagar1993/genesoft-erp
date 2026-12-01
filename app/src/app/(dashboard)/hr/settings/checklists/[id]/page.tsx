import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { listChecklistTemplates } from "@/app/actions/hr/checklists"
import { Button } from "@/components/ui/button"
import { canManageHR } from "../../leave-types/can-manage"
import { ChecklistForm } from "../checklist-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Checklist | Genesoft ERP" }

export default async function ChecklistPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!(await canManageHR())) notFound()
    const res = id === "new" ? null : await listChecklistTemplates()
    const t = res?.success ? res.data.find((x) => x.id === id) : undefined
    if (id !== "new" && !t) notFound()
    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to checklists"><Link href="/hr/settings/checklists"><ArrowLeft className="h-4 w-4" /></Link></Button>
                <h1 className="text-xl font-semibold">{t ? t.name : "New checklist"}</h1>
            </div>
            <ChecklistForm template={t ?? null} />
        </div>
    )
}
