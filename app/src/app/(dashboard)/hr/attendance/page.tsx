import Link from "next/link"
import { getAttendanceToday, type TodayState } from "@/app/actions/hr/attendance"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDocDate } from "../../sales/invoices/invoice-status"
import { canManageHR } from "../settings/leave-types/can-manage"
import { DecideCorrection } from "./decide-correction"

export const dynamic = "force-dynamic"
export const metadata = { title: "Attendance | Genesoft ERP" }

const STATE: Record<TodayState, { label: string; tone: string }> = {
    IN: { label: "In", tone: "text-emerald-700 dark:text-emerald-400" },
    ON_BREAK: { label: "On a break", tone: "text-amber-700 dark:text-amber-400" },
    DONE: { label: "Clocked out", tone: "text-muted-foreground" },
    ON_LEAVE: { label: "On leave", tone: "text-sky-700 dark:text-sky-400" },
    ABSENT: { label: "Absent", tone: "text-red-700 dark:text-red-400" },
    NOT_IN: { label: "Not in yet", tone: "text-muted-foreground" },
}

/** Today across the team, and correction requests waiting for a manager */
export default async function AttendancePage() {
    const [data, canEdit] = await Promise.all([getAttendanceToday(), canManageHR()])
    const count = (s: TodayState) => data.people.filter((p) => p.state === s).length
    return (
        <div className="space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Attendance</h1>
                <p className="text-sm text-muted-foreground">{formatDocDate(data.today)}{data.workingDay ? "" : " · not a working day"}</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3 text-sm sm:grid-cols-5">
                {([["In now", count("IN") + count("ON_BREAK")], ["Clocked out", count("DONE")], ["On leave", count("ON_LEAVE")], ["Absent", count("ABSENT")], ["Not in yet", count("NOT_IN")]] as const).map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-base font-semibold tabular-nums">{v}</dd></div>
                ))}
            </dl>

            {data.corrections.length > 0 && (
                <section aria-labelledby="corr-h" className="rounded-lg border bg-card">
                    <h2 id="corr-h" className="px-4 pt-3 text-base font-semibold">Corrections waiting ({data.corrections.length})</h2>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Employee</TableHead>
                                <TableHead>Day</TableHead>
                                <TableHead>In</TableHead>
                                <TableHead>Out</TableHead>
                                <TableHead>Why</TableHead>
                                {canEdit && <TableHead><span className="sr-only">Decide</span></TableHead>}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.corrections.map((c) => (
                                <TableRow key={c.id}>
                                    <TableCell className="font-medium"><Link href={`/hr/attendance/${c.employeeId}?week=${c.date}`} className="text-primary underline-offset-4 hover:underline">{c.employeeName}</Link></TableCell>
                                    <TableCell className="tabular-nums">{formatDocDate(c.date)}</TableCell>
                                    <TableCell className="tabular-nums">{c.checkIn ?? "—"}</TableCell>
                                    <TableCell className="tabular-nums">{c.checkOut ?? "—"}</TableCell>
                                    <TableCell className="max-w-xs whitespace-normal">{c.reason}</TableCell>
                                    {canEdit && <TableCell className="text-right"><DecideCorrection id={c.id} name={c.employeeName} /></TableCell>}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </section>
            )}

            <section aria-labelledby="today-h" className="rounded-lg border bg-card">
                <h2 id="today-h" className="px-4 pt-3 text-base font-semibold">Today</h2>
                {data.people.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">No current employees yet.</p>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Employee</TableHead>
                                <TableHead>Now</TableHead>
                                <TableHead>In</TableHead>
                                <TableHead>Out</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.people.map((p) => (
                                <TableRow key={p.id}>
                                    <TableCell>
                                        <Link href={`/hr/attendance/${p.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{p.name}</Link>
                                        <span className="block text-xs text-muted-foreground">{p.number}{p.department ? ` · ${p.department}` : ""}</span>
                                    </TableCell>
                                    <TableCell className={STATE[p.state].tone}>{STATE[p.state].label}{p.leave && p.state === "ON_LEAVE" ? <span className="text-muted-foreground"> · {p.leave}</span> : null}</TableCell>
                                    <TableCell className="tabular-nums">{p.checkIn ?? "—"}</TableCell>
                                    <TableCell className="tabular-nums">{p.checkOut ?? "—"}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </section>
        </div>
    )
}
