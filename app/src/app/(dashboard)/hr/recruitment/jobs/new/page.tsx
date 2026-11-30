import { getJobFormLookups } from "@/app/actions/recruitment"
import { JobForm } from "../job-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "New Job Opening | Genesoft ERP" }

export default async function NewJobPage() {
    return <JobForm job={null} lookups={await getJobFormLookups()} />
}
