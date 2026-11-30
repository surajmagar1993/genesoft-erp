import type { AttendanceDay, AttendanceSummary, DayKind } from "@/lib/attendance-days"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

const KIND: Record<DayKind, { label: string; tone: string }> = {
    PRESENT: { label: "Present", tone: "text-emerald-700 dark:text-emerald-400" },
    LATE: { label: "Late", tone: "text-amber-700 dark:text-amber-400" },
    HALF_DAY: { label: "Half day", tone: "text-amber-700 dark:text-amber-400" },
    ABSENT: { label: "Absent", tone: "text-red-700 dark:text-red-400" },
    LEAVE: { label: "Leave", tone: "text-sky-700 dark:text-sky-400" },
    HOLIDAY: { label: "Holiday", tone: "text-violet-700 dark:text-violet-400" },
    WEEKEND: { label: "Weekend", tone: "text-muted-foreground" },
    NOT_MARKED: { label: "Not marked", tone: "text-muted-foreground" },
    UPCOMING: { label: "—", tone: "text-muted-foreground" },
}

const dayName = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })

/** A week's summary bar and one row per day (presentational: HR pages and the Employee Portal) */
export function AttendanceWeekView({ days, summary, today, action }: { days: AttendanceDay[]; summary: AttendanceSummary; today: string; action?: (day: AttendanceDay) => React.ReactNode }) {
    const items: [string, number][] = [["Payable days", summary.payable], ["Present", summary.present], ["Paid leave", summary.paidLeave], ["Unpaid leave", summary.unpaidLeave], ["Absent", summary.absent], ["Holidays", summary.holidays], ["Weekends", summary.weekends], ["Hours", summary.hours]]
    return (
        <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3 text-sm sm:grid-cols-4 lg:grid-cols-8">
                {items.map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-base font-semibold tabular-nums">{v}</dd></div>
                ))}
            </dl>
            <div className="rounded-lg border bg-card">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Day</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>In</TableHead>
                            <TableHead>Out</TableHead>
                            <TableHead className="text-right">Break</TableHead>
                            <TableHead className="text-right">Hours</TableHead>
                            {action && <TableHead><span className="sr-only">Actions</span></TableHead>}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {days.map((d) => (
                            <TableRow key={d.date} className={cn(d.date === today && "bg-primary/5")}>
                                <TableCell className="whitespace-nowrap font-medium">{dayName(d.date)}{d.date === today && <span className="ml-1 text-xs text-muted-foreground">(today)</span>}</TableCell>
                                <TableCell className={KIND[d.kind].tone}>
                                    {KIND[d.kind].label}
                                    {d.label && <span className="text-muted-foreground"> · {d.label}</span>}
                                    {d.leave?.half && <span className="text-muted-foreground"> · half-day leave</span>}
                                    {!!d.lateMinutes && <span className="text-amber-700 dark:text-amber-400"> · {d.lateMinutes} min late</span>}
                                    {!!d.earlyMinutes && <span className="text-amber-700 dark:text-amber-400"> · left {d.earlyMinutes} min early</span>}
                                </TableCell>
                                <TableCell className="tabular-nums">{d.checkIn ?? "—"}</TableCell>
                                <TableCell className="tabular-nums">{d.checkOut ?? "—"}</TableCell>
                                <TableCell className="text-right tabular-nums">{d.breakMinutes ? `${d.breakMinutes} min` : "—"}</TableCell>
                                <TableCell className="text-right tabular-nums">{d.hours ?? "—"}</TableCell>
                                {action && <TableCell className="text-right">{action(d)}</TableCell>}
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>
        </div>
    )
}
