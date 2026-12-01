import Link from "next/link"
import type { ChecklistSummaryRow } from "@/app/actions/hr/checklists"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

const date = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`))

/** People with an open (or recently finished) onboarding/offboarding checklist */
export function ChecklistSummary({ rows, empty }: { rows: ChecklistSummaryRow[]; empty: string }) {
    if (!rows.length) return <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">{empty}</p>
    return (
        <div className="rounded-lg border bg-card">
            <Table>
                <TableHeader><TableRow><TableHead>Employee</TableHead><TableHead>Checklist</TableHead><TableHead>Started</TableHead><TableHead className="text-right">Done</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                <TableBody>
                    {rows.map((r) => (
                        <TableRow key={r.id}>
                            <TableCell><Link href={`/hr/employees/${r.employeeId}`} className="font-medium text-primary underline-offset-4 hover:underline">{r.employee}</Link></TableCell>
                            <TableCell>{r.name}</TableCell>
                            <TableCell className="tabular-nums">{date(r.startDate)}</TableCell>
                            <TableCell className="text-right tabular-nums">{r.done} of {r.total}</TableCell>
                            <TableCell>{r.completedAt ? <span className="text-emerald-700 dark:text-emerald-400">Complete {date(r.completedAt)}</span> : r.overdue ? <span className="font-medium text-destructive">{r.overdue} overdue</span> : "In progress"}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    )
}
