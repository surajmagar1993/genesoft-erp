import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { listLetterTemplates } from "@/app/actions/hr/letters"
import { Button } from "@/components/ui/button"
import { canManageHR } from "../../leave-types/can-manage"
import { TemplateForm } from "../template-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Letter template | Genesoft ERP" }

/** New (/new) or existing template */
export default async function LetterTemplatePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!(await canManageHR())) notFound()
    const res = id === "new" ? null : await listLetterTemplates()
    const t = res?.success ? res.data.find((x) => x.id === id) : undefined
    if (id !== "new" && !t) notFound()
    return (
        <div className="mx-auto max-w-5xl space-y-4">
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to letter templates"><Link href="/hr/settings/letters"><ArrowLeft className="h-4 w-4" /></Link></Button>
                <h1 className="text-xl font-semibold">{t ? t.title : "New letter template"}</h1>
            </div>
            <TemplateForm template={t ? { id: t.id, kind: t.kind, title: t.title, body: t.body } : null} />
        </div>
    )
}
