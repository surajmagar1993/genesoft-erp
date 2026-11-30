import Link from "next/link"
import { getTeamLeaveBalances } from "@/app/actions/hr/leave-balances"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { YearNav } from "./year-nav"

export const dynamic = "force-dynamic"
export const metadata = { title: "Leave Balances | Genesoft ERP" }

/** Everyone's leave left per type in a leave year (?year=) */
export default async function LeaveBalancesPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
    const { year } = await searchParams
    const data = await getTeamLeaveBalances(year ? Number(year) : undefined)
    const types = data.rows[0]?.balances ?? []
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold">Leave balances</h1>
                <YearNav base="/hr/leave-balances" year={data.year} startMonth={data.startMonth} currentYear={data.currentYear} />
            </div>
            {!data.policies && <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Allowances and balances come with leave policies, which aren&apos;t in your plan. Days taken are shown.</p>}
            {data.rows.length === 0 || types.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                    {data.rows.length === 0 ? "No current employees yet." : <>No leave types yet. Add them in <Link href="/hr/settings/leave-types" className="font-medium text-primary underline-offset-4 hover:underline">HR settings → Leave types</Link>.</>}
                </div>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Employee</TableHead>
                                {types.map((t) => <TableHead key={t.leaveTypeId} className="text-right"><abbr title={t.name} className="no-underline">{t.code}</abbr></TableHead>)}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.rows.map((r) => (
                                <TableRow key={r.employeeId}>
                                    <TableCell>
                                        <Link href={`/hr/leave-balances/${r.employeeId}?year=${data.year}`} className="font-medium text-primary underline-offset-4 hover:underline">{r.name}</Link>
                                        <span className="block text-xs text-muted-foreground">{r.number}{r.department ? ` · ${r.department}` : ""}</span>
                                    </TableCell>
                                    {r.balances.map((b) => (
                                        <TableCell key={b.leaveTypeId} className="text-right tabular-nums">
                                            {b.available === null ? <span className="text-muted-foreground">{b.used ? `${b.used} taken` : "—"}</span> : <><span className="font-medium">{b.available}</span><span className="text-muted-foreground"> / {b.total}</span></>}
                                            {b.pending > 0 && <span className="block text-xs text-amber-700 dark:text-amber-400">{b.pending} waiting</span>}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
            <p className="text-xs text-muted-foreground">Left / total for the year (carried forward + given so far + adjustments). Open someone to see the details or adjust their balance.</p>
        </div>
    )
}
