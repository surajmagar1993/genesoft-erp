import { notFound } from "next/navigation"
import { getCycle } from "@/app/actions/hr/performance"
import { CycleForm } from "../../cycle-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Edit Review Cycle | Genesoft ERP" }

export default async function EditCyclePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const d = await getCycle(id)
    if (!d) notFound()
    return <CycleForm cycle={d.cycle} />
}
