"use client"

import Link from "next/link"
import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { ChevronLeft, ChevronRight, Clock } from "lucide-react"
import { toast } from "sonner"
import { reopenTimesheet, submitTimesheet, type TimesheetWeek } from "@/app/actions/timesheets"
import { unwrap } from "@/lib/action-result"
import { confirmAction } from "@/components/confirm-dialog"
import { ApprovalCard } from "@/components/approval-card"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

const STATUS: Record<string, { label: string; tone: string }> = {
    DRAFT: { label: "Not submitted", tone: "text-muted-foreground" },
    SUBMITTED: { label: "Waiting for approval", tone: "text-amber-700 dark:text-amber-400" },
    APPROVED: { label: "Approved", tone: "text-emerald-700 dark:text-emerald-400" },
    REJECTED: { label: "Rejected: change it and submit again", tone: "text-red-700 dark:text-red-400" },
}
const dayLabel = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`))
const shift = (iso: string, days: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10) }
const h = (n: number) => `${Math.round(n * 100) / 100} h`

export function TimesheetWeekView({ data }: { data: TimesheetWeek }) {
    const router = useRouter()
    const [busy, start] = useTransition()
    const href = (week: string, employee = data.employeeId) => `/projects/timesheets?${new URLSearchParams({ week, ...(employee ? { employee } : {}) })}`
    const days = Array.from({ length: 7 }, (_, i) => shift(data.weekStart, i))
    const total = data.entries.reduce((s, e) => s + e.hours, 0)
    const billable = data.entries.filter((e) => e.isBillable).reduce((s, e) => s + e.hours, 0)
    const status = STATUS[data.status] ?? STATUS.DRAFT
    const run = (fn: () => Promise<string>) => start(async () => {
        try { toast.success(await fn()); router.refresh() } catch (err) { toast.error(err instanceof Error ? err.message : "That didn't go through") }
    })

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-card p-3">
                <div className="flex flex-wrap items-end gap-3">
                    <div className="grid gap-1">
                        <Label htmlFor="ts-employee">Person</Label>
                        <Select value={data.employeeId ?? ""} onValueChange={(v) => router.push(href(data.weekStart, v))}>
                            <SelectTrigger id="ts-employee" className="h-9 w-56"><SelectValue placeholder="Choose a person">{data.employees.find((e) => e.id === data.employeeId)?.name}</SelectValue></SelectTrigger>
                            <SelectContent>{data.employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <nav aria-label="Week" className="flex items-center gap-1">
                        <Button asChild size="icon" variant="outline" className="h-9 w-9"><Link href={href(shift(data.weekStart, -7))} aria-label="Previous week"><ChevronLeft className="h-4 w-4" aria-hidden="true" /></Link></Button>
                        <span className="min-w-44 px-2 text-center text-sm font-medium">{dayLabel(days[0])} – {dayLabel(days[6])}</span>
                        <Button asChild size="icon" variant="outline" className="h-9 w-9"><Link href={href(shift(data.weekStart, 7))} aria-label="Next week"><ChevronRight className="h-4 w-4" aria-hidden="true" /></Link></Button>
                    </nav>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-sm font-medium ${status.tone}`}>{status.label}</span>
                    <Button asChild size="sm" variant="outline" className="h-9"><Link href="/projects"><Clock className="mr-1.5 h-4 w-4" aria-hidden="true" /> Log time</Link></Button>
                    {data.employeeId && (data.status === "DRAFT" || data.status === "REJECTED") && (
                        <Button size="sm" className="h-9" disabled={busy || !data.entries.length} onClick={() => run(async () => {
                            const { status: s } = unwrap(await submitTimesheet(data.employeeId!, data.weekStart))
                            return s === "APPROVED" ? "Submitted: no approval needed, it's approved" : "Submitted for approval"
                        })}>Submit week</Button>
                    )}
                    {data.timesheetId && data.status === "SUBMITTED" && (
                        <Button size="sm" variant="outline" className="h-9" disabled={busy} onClick={() => run(async () => { unwrap(await reopenTimesheet(data.timesheetId!)); return "Withdrawn: you can change it now" })}>Withdraw</Button>
                    )}
                    {data.timesheetId && data.status === "APPROVED" && (
                        <Button size="sm" variant="outline" className="h-9" disabled={busy} onClick={async () => {
                            if (!(await confirmAction({ title: "Reopen this approved week?", description: data.approvalOn ? "It will need approving again before its hours can be invoiced." : "Its hours can be changed again." }))) return
                            run(async () => { unwrap(await reopenTimesheet(data.timesheetId!)); return "Reopened" })
                        }}>Reopen</Button>
                    )}
                </div>
            </div>

            {!data.employeeId && <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Your login isn&apos;t linked to an employee record. Choose a person to see their week.</p>}
            {data.approvalOn && <p className="text-xs text-muted-foreground">Your business approves timesheets: only hours from approved weeks can be invoiced.</p>}
            {data.timesheetId && <ApprovalCard key={`${data.timesheetId}-${data.status}`} docType="TIMESHEET" docId={data.timesheetId} />}

            <Card>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-32">Day</TableHead>
                            <TableHead>Project</TableHead>
                            <TableHead>Work</TableHead>
                            <TableHead>Billing</TableHead>
                            <TableHead className="text-right">Hours</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {days.map((d) => {
                            const rows = data.entries.filter((e) => e.date === d)
                            if (!rows.length) return <TableRow key={d}><TableCell className="text-muted-foreground">{dayLabel(d)}</TableCell><TableCell colSpan={3} className="text-muted-foreground">No time logged</TableCell><TableCell className="text-right tabular-nums text-muted-foreground">0 h</TableCell></TableRow>
                            return rows.map((e, i) => (
                                <TableRow key={e.id}>
                                    <TableCell className="font-medium">{i ? "" : dayLabel(d)}</TableCell>
                                    <TableCell>{e.project}{e.task ? <span className="text-muted-foreground"> · {e.task}</span> : null}</TableCell>
                                    <TableCell className="max-w-80 truncate" title={e.description}>{e.description}</TableCell>
                                    <TableCell className="text-muted-foreground">{e.isBilled ? "Invoiced" : e.isBillable ? "Billable" : "Not billable"}</TableCell>
                                    <TableCell className="text-right tabular-nums">{h(e.hours)}</TableCell>
                                </TableRow>
                            ))
                        })}
                        <TableRow className="font-semibold">
                            <TableCell colSpan={4}>Week total <span className="font-normal text-muted-foreground">· billable {h(billable)}</span></TableCell>
                            <TableCell className="text-right tabular-nums">{h(total)}</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            </Card>
        </div>
    )
}
