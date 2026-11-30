import Link from "next/link"
import { ArrowLeft, Plus } from "lucide-react"
import { getPrograms } from "@/app/actions/hr/performance"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDocDate } from "../../../sales/invoices/invoice-status"
import { canManageHR } from "../../settings/leave-types/can-manage"
import { CATEGORY_LABEL, MODE_LABEL, PROGRAM_LABEL } from "../labels"

export const dynamic = "force-dynamic"
export const metadata = { title: "Training | Genesoft ERP" }

export default async function TrainingPage() {
    const [programs, canEdit] = await Promise.all([getPrograms(), canManageHR()])
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to performance"><Link href="/hr/performance"><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <h1 className="text-xl font-semibold">Training</h1>
                </div>
                {canEdit && <Button asChild size="sm"><Link href="/hr/performance/training/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New programme</Link></Button>}
            </div>
            {programs.length === 0 ? (
                <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No training programmes yet.</p>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Programme</TableHead>
                                <TableHead>Kind</TableHead>
                                <TableHead>Dates</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Enrolled</TableHead>
                                <TableHead className="text-right">Completed</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {programs.map((p) => (
                                <TableRow key={p.id}>
                                    <TableCell><Link href={`/hr/performance/training/${p.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{p.title}</Link> <span className="text-xs text-muted-foreground">{p.code}</span></TableCell>
                                    <TableCell>{CATEGORY_LABEL[p.category]} · {MODE_LABEL[p.mode]}</TableCell>
                                    <TableCell className="tabular-nums">{p.startDate ? formatDocDate(p.startDate) : "—"}{p.endDate ? ` – ${formatDocDate(p.endDate)}` : ""}</TableCell>
                                    <TableCell>{PROGRAM_LABEL[p.status]}</TableCell>
                                    <TableCell className="text-right tabular-nums">{p.enrolled} / {p.seats}</TableCell>
                                    <TableCell className="text-right tabular-nums">{p.completed}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
