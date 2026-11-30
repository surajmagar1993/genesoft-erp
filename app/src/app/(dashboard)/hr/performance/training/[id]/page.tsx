import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { getProgram } from "@/app/actions/hr/performance"
import { Button } from "@/components/ui/button"
import { canManageHR } from "../../../settings/leave-types/can-manage"
import { ProgramForm } from "../program-form"
import { Enrolments } from "./enrolments"

export const dynamic = "force-dynamic"
export const metadata = { title: "Training Programme | Genesoft ERP" }

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const [d, canEdit] = await Promise.all([getProgram(id), canManageHR()])
    if (!d) notFound()
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to training"><Link href="/hr/performance/training"><ArrowLeft className="h-4 w-4" /></Link></Button>
                <div>
                    <h1 className="text-xl font-semibold">{d.program.title}</h1>
                    <p className="text-xs text-muted-foreground">{d.program.code}</p>
                </div>
            </div>
            <Enrolments programId={d.program.id} enrollments={d.enrollments} toEnrol={d.toEnrol} seatsLeft={d.program.seats - d.enrollments.filter((e) => e.status !== "DROPPED").length} open={!["COMPLETED", "ARCHIVED"].includes(d.program.status)} canEdit={canEdit} />
            <ProgramForm program={d.program} canEdit={canEdit} />
        </div>
    )
}
