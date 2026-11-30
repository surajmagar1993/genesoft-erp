import { notFound } from "next/navigation"
import { getJob, getJobFormLookups } from "@/app/actions/recruitment"
import { JobForm } from "../../job-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Edit Job Opening | Genesoft ERP" }

export default async function EditJobPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const [d, lookups] = await Promise.all([getJob(id), getJobFormLookups()])
    if (!d) notFound()
    return <JobForm job={d.job} lookups={lookups} />
}
