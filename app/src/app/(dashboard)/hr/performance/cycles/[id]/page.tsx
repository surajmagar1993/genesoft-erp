import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Pencil } from "lucide-react"
import { getCycle } from "@/app/actions/hr/performance"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDocDate } from "../../../../sales/invoices/invoice-status"
import { canManageHR } from "../../../settings/leave-types/can-manage"
import { CYCLE_LABEL, REVIEW_LABEL } from "../../labels"
import { AddPeople, AdvanceCycle } from "./cycle-actions"

export const dynamic = "force-dynamic"
export const metadata = { title: "Review Cycle | Genesoft ERP" }

export default async function CyclePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const [d, canEdit] = await Promise.all([getCycle(id), canManageHR()])
    if (!d) notFound()
    const c = d.cycle
    return (
        <div className="mx-auto max-w-5xl space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to performance"><Link href="/hr/performance"><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <div>
                        <h1 className="text-xl font-semibold">{c.title}</h1>
                        <p className="text-sm text-muted-foreground">{c.code} · {formatDocDate(c.startDate)} – {formatDocDate(c.endDate)} · {CYCLE_LABEL[c.status]}</p>
                    </div>
                </div>
                {canEdit && (
                    <div className="flex flex-wrap gap-2">
                        {c.status !== "COMPLETED" && <Button asChild size="sm" variant="outline"><Link href={`/hr/performance/cycles/${c.id}/edit`}><Pencil className="mr-1 h-4 w-4" aria-hidden="true" /> Edit</Link></Button>}
                        {c.next && <AdvanceCycle id={c.id} next={c.next} label={CYCLE_LABEL[c.next]} />}
                    </div>
                )}
            </div>
            {c.description && <p className="rounded-lg border bg-card p-3 text-sm">{c.description}</p>}

            <section aria-labelledby="rv-h" className="rounded-lg border bg-card">
                <h2 id="rv-h" className="px-4 pt-3 text-base font-semibold">Reviews ({d.reviews.length})</h2>
                {d.reviews.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">Nobody in this cycle yet.</p>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Employee</TableHead>
                                <TableHead>Reviewer</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Goals done</TableHead>
                                <TableHead className="text-right">Self</TableHead>
                                <TableHead className="text-right">Final</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {d.reviews.map((r) => (
                                <TableRow key={r.id}>
                                    <TableCell><Link href={`/hr/performance/reviews/${r.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{r.employee}</Link> <span className="text-xs text-muted-foreground">{r.number}</span></TableCell>
                                    <TableCell>{r.reviewer ?? <span className="text-muted-foreground">Not set</span>}</TableCell>
                                    <TableCell>{REVIEW_LABEL[r.status] ?? r.status}</TableCell>
                                    <TableCell className="text-right tabular-nums">{r.goals === null ? "—" : `${r.goals}%`}</TableCell>
                                    <TableCell className="text-right tabular-nums">{r.selfRating ?? "—"}</TableCell>
                                    <TableCell className="text-right tabular-nums font-semibold">{r.finalRating ?? "—"}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </section>
            {canEdit && c.status !== "COMPLETED" && d.toAdd.length > 0 && <AddPeople cycleId={c.id} people={d.toAdd} />}
        </div>
    )
}
