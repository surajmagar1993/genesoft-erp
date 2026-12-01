import Link from "next/link"
import { exitSummary } from "@/app/actions/hr/exits"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { canManageHR } from "../settings/leave-types/can-manage"

export const dynamic = "force-dynamic"
export const metadata = { title: "Exits | Genesoft ERP" }

const date = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`))

/** Full HR: exits in progress (with clearances and interview), then those completed in the last 90 days */
export default async function ExitsPage() {
    const manager = await canManageHR()
    const res = manager ? await exitSummary() : null
    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Exits</h1>
                <p className="text-sm text-muted-foreground">Start an exit from an employee&apos;s page. They stay active until the exit is completed.</p>
            </div>
            {!manager ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Exits are managed by people with Full HR access.</p>
            ) : !res?.success ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res?.error ?? "Exits couldn't be loaded."}</p>
            ) : res.data.rows.length === 0 ? (
                <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Nobody is leaving.</p>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader><TableRow><TableHead>Employee</TableHead><TableHead>Leaving by</TableHead><TableHead>Last working day</TableHead><TableHead className="text-right">Clearances</TableHead><TableHead>Interview</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {res.data.rows.map((r) => (
                                <TableRow key={r.id}>
                                    <TableCell><Link href={`/hr/employees/${r.employeeId}`} className="font-medium text-primary underline-offset-4 hover:underline">{r.employee}</Link></TableCell>
                                    <TableCell>{r.type === "RESIGNATION" ? "Resignation" : "Termination"}</TableCell>
                                    <TableCell className="tabular-nums">{date(r.lastWorkingDay)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{r.tasksTotal === null ? "—" : `${r.tasksDone} of ${r.tasksTotal}`}</TableCell>
                                    <TableCell>{r.interviewed ? "Done" : "—"}</TableCell>
                                    <TableCell>{r.status === "COMPLETED" ? <span className="text-emerald-700 dark:text-emerald-400">Completed</span> : r.lastWorkingDay < res.data.today ? <span className="font-medium text-destructive">Last day passed</span> : "In progress"}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
