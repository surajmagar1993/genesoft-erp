import Link from "next/link"
import { Plus } from "lucide-react"
import { getJobs } from "@/app/actions/recruitment"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { JOB_LABEL } from "./labels"

export const dynamic = "force-dynamic"
export const metadata = { title: "Recruitment | Genesoft ERP" }

export default async function RecruitmentPage() {
    const jobs = await getJobs()
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold">Recruitment</h1>
                <Button asChild size="sm"><Link href="/hr/recruitment/jobs/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New job opening</Link></Button>
            </div>
            {jobs.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center">
                    <p className="font-semibold">No job openings yet</p>
                    <p className="mt-1 text-sm text-muted-foreground">Add a job opening, then add candidates with their CV and move them through screening, interviews and an offer to hiring.</p>
                </div>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Job</TableHead>
                                <TableHead>Department</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">In the running</TableHead>
                                <TableHead className="text-right">Hired</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {jobs.map((j) => (
                                <TableRow key={j.id}>
                                    <TableCell><Link href={`/hr/recruitment/jobs/${j.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{j.title}</Link> <span className="text-xs text-muted-foreground">{j.code} · {j.location}</span></TableCell>
                                    <TableCell>{j.department ?? "—"}</TableCell>
                                    <TableCell>{JOB_LABEL[j.status]}</TableCell>
                                    <TableCell className="text-right tabular-nums">{j.active}</TableCell>
                                    <TableCell className="text-right tabular-nums">{j.hired} / {j.positions}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
