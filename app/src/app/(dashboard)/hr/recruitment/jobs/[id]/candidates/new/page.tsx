import { notFound } from "next/navigation"
import { getJob } from "@/app/actions/recruitment"
import { CandidateForm } from "./candidate-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Add Candidate | Genesoft ERP" }

export default async function NewCandidatePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const d = await getJob(id)
    if (!d) notFound()
    return <CandidateForm jobId={d.job.id} jobTitle={d.job.title} currency={d.job.currencyCode} />
}
