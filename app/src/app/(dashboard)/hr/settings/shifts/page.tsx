import Link from "next/link"
import { ArrowLeft, Plus } from "lucide-react"
import { getShifts } from "@/app/actions/hr/shifts"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { canManageHR } from "../leave-types/can-manage"

export const dynamic = "force-dynamic"
export const metadata = { title: "Shifts | Genesoft ERP" }

export default async function ShiftsPage() {
    const [{ shifts, enabled }, canEdit] = await Promise.all([getShifts(), canManageHR()])
    return (
        <div className="mx-auto max-w-5xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to HR settings">
                        <Link href="/hr/settings"><ArrowLeft className="h-4 w-4" /></Link>
                    </Button>
                    <h1 className="text-xl font-semibold">Shifts</h1>
                </div>
                {canEdit && enabled && <Button asChild size="sm"><Link href="/hr/settings/shifts/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New shift</Link></Button>}
            </div>
            {!enabled && <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Shifts aren&apos;t in your plan. Attendance is recorded without late or early marks.</p>}
            {shifts.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center">
                    <p className="font-semibold">No shifts yet</p>
                    <p className="mt-1 text-sm text-muted-foreground">Add your working hours. Check-ins after the grace time are marked late, and short days can count as half days.</p>
                </div>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Shift</TableHead>
                                <TableHead>Hours</TableHead>
                                <TableHead className="text-right">Grace</TableHead>
                                <TableHead className="text-right">Break</TableHead>
                                <TableHead className="text-right">Half day below</TableHead>
                                <TableHead className="text-right">People</TableHead>
                                <TableHead>Status</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {shifts.map((s) => (
                                <TableRow key={s.id}>
                                    <TableCell>
                                        <Link href={`/hr/settings/shifts/${s.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{s.name}</Link>
                                        {s.isDefault && <span className="ml-2 text-xs text-muted-foreground">default</span>}
                                    </TableCell>
                                    <TableCell className="tabular-nums">{s.startTime}–{s.endTime} <span className="text-xs text-muted-foreground">({s.plannedHours} h)</span></TableCell>
                                    <TableCell className="text-right tabular-nums">{s.graceMinutes} min</TableCell>
                                    <TableCell className="text-right tabular-nums">{s.breakMinutes} min</TableCell>
                                    <TableCell className="text-right tabular-nums">{s.halfDayBelowHours === null ? "—" : `${s.halfDayBelowHours} h`}</TableCell>
                                    <TableCell className="text-right tabular-nums">{s.people}</TableCell>
                                    <TableCell className={s.isActive ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>{s.isActive ? "Active" : "Off"}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
            <p className="text-xs text-muted-foreground">People without a shift of their own work the default shift. &quot;People&quot; counts those put on a shift as of today.</p>
        </div>
    )
}
