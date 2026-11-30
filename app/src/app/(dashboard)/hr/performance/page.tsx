import Link from "next/link"
import { GraduationCap, Plus } from "lucide-react"
import { getCycles } from "@/app/actions/hr/performance"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDocDate } from "../../sales/invoices/invoice-status"
import { canManageHR } from "../settings/leave-types/can-manage"
import { CYCLE_LABEL } from "./labels"

export const dynamic = "force-dynamic"
export const metadata = { title: "Performance | Genesoft ERP" }

/** Review cycles; training has its own page */
export default async function PerformancePage() {
    const [cycles, canEdit] = await Promise.all([getCycles(), canManageHR()])
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold">Performance</h1>
                <div className="flex flex-wrap gap-2">
                    <Button asChild size="sm" variant="outline"><Link href="/hr/performance/training"><GraduationCap className="mr-1 h-4 w-4" aria-hidden="true" /> Training</Link></Button>
                    {canEdit && <Button asChild size="sm"><Link href="/hr/performance/cycles/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New review cycle</Link></Button>}
                </div>
            </div>
            {cycles.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center">
                    <p className="font-semibold">No review cycles yet</p>
                    <p className="mt-1 text-sm text-muted-foreground">A review cycle covers a period (a year or a half). Add people to it, set their goals, then each writes a self-review and their manager completes the review.</p>
                </div>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Cycle</TableHead>
                                <TableHead>Period</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Reviews done</TableHead>
                                <TableHead className="text-right">Goals</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {cycles.map((c) => (
                                <TableRow key={c.id}>
                                    <TableCell><Link href={`/hr/performance/cycles/${c.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{c.title}</Link> <span className="text-xs text-muted-foreground">{c.code}</span></TableCell>
                                    <TableCell className="tabular-nums">{formatDocDate(c.startDate)} – {formatDocDate(c.endDate)}</TableCell>
                                    <TableCell>{CYCLE_LABEL[c.status]}</TableCell>
                                    <TableCell className="text-right tabular-nums">{c.completed} / {c.reviews}</TableCell>
                                    <TableCell className="text-right tabular-nums">{c.goals}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
