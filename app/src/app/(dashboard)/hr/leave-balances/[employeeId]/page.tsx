import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { getEmployeeLeaveDetail } from "@/app/actions/hr/leave-balances"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { leaveYearLabel } from "@/lib/leave-days"
import { canManageHR } from "../../settings/leave-types/can-manage"
import { YearNav } from "../year-nav"
import { AdjustmentForm, DeleteAdjustmentButton } from "./adjustment-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Leave Balance | Genesoft ERP" }

const KIND: Record<string, string> = { OPENING: "Opening balance", GRANT: "Granted", CORRECTION: "Correction", COMP_OFF: "Comp-off" }

/** One employee's leave balance per type for a leave year, with the adjustments made by hand */
export default async function EmployeeLeaveBalancePage({ params, searchParams }: { params: Promise<{ employeeId: string }>; searchParams: Promise<{ year?: string }> }) {
    const [{ employeeId }, { year }] = await Promise.all([params, searchParams])
    const [d, canEdit] = await Promise.all([getEmployeeLeaveDetail(employeeId, year ? Number(year) : undefined), canManageHR()])
    if (!d) notFound()
    const n = (v: number) => (v ? v : "—")
    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to leave balances">
                        <Link href={`/hr/leave-balances?year=${d.year}`}><ArrowLeft className="h-4 w-4" /></Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold">{d.employee.name}</h1>
                        <p className="text-xs text-muted-foreground">{d.employee.number} · leave year {leaveYearLabel(d.year, d.startMonth)}</p>
                    </div>
                </div>
                <YearNav base={`/hr/leave-balances/${d.employee.id}`} year={d.year} startMonth={d.startMonth} currentYear={d.currentYear} />
            </div>

            <section aria-labelledby="bal-h" className="rounded-lg border bg-card">
                <h2 id="bal-h" className="px-4 pt-3 text-base font-semibold">Balances</h2>
                {d.balances.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">No leave types yet.</p>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Leave type</TableHead>
                                <TableHead className="text-right">Carried</TableHead>
                                <TableHead className="text-right">Given</TableHead>
                                <TableHead className="text-right">Adjusted</TableHead>
                                <TableHead className="text-right">Taken</TableHead>
                                <TableHead className="text-right">Waiting</TableHead>
                                <TableHead className="text-right">Left</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {d.balances.map((b) => (
                                <TableRow key={b.leaveTypeId}>
                                    <TableCell className="font-medium">{b.name} <span className="text-xs text-muted-foreground">{b.code}{b.isPaid ? "" : " · unpaid"}</span></TableCell>
                                    <TableCell className="text-right tabular-nums">{b.total === null ? "—" : n(b.carried)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{b.total === null ? "—" : n(b.given)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{b.total === null ? "—" : n(b.adjusted)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{n(b.used)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{n(b.pending)}</TableCell>
                                    <TableCell className="text-right font-semibold tabular-nums">{b.available === null ? "—" : b.available}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </section>

            {d.policies && canEdit && d.adjustable && d.paidTypes.length > 0 && <AdjustmentForm employeeId={d.employee.id} year={d.year} types={d.paidTypes} />}

            <section aria-labelledby="adj-h" className="rounded-lg border bg-card">
                <h2 id="adj-h" className="px-4 pt-3 text-base font-semibold">Adjustments this leave year</h2>
                {d.adjustments.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">None. Opening balances, extra days granted and corrections show here.</p>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Date</TableHead>
                                <TableHead>Leave type</TableHead>
                                <TableHead>Kind</TableHead>
                                <TableHead className="text-right">Days</TableHead>
                                <TableHead>Reason</TableHead>
                                {canEdit && <TableHead><span className="sr-only">Remove</span></TableHead>}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {d.adjustments.map((a) => (
                                <TableRow key={a.id}>
                                    <TableCell className="tabular-nums">{a.createdAt}</TableCell>
                                    <TableCell>{a.leaveTypeName}</TableCell>
                                    <TableCell>{KIND[a.kind] ?? a.kind}</TableCell>
                                    <TableCell className="text-right tabular-nums">{a.days > 0 ? `+${a.days}` : a.days}</TableCell>
                                    <TableCell className="max-w-xs whitespace-normal">{a.reason}</TableCell>
                                    {canEdit && <TableCell className="text-right"><DeleteAdjustmentButton id={a.id} /></TableCell>}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </section>
        </div>
    )
}
