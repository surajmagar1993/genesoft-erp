import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react"
import { getEmployeeAttendanceWeek } from "@/app/actions/hr/attendance"
import { AttendanceWeekView } from "@/components/hr/attendance-week"
import { Button } from "@/components/ui/button"
import { formatDocDate } from "../../../sales/invoices/invoice-status"

export const dynamic = "force-dynamic"
export const metadata = { title: "Attendance | Genesoft ERP" }

const shift = (day: string, n: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)

/** One person's attendance week (?week= any day in it) */
export default async function EmployeeAttendancePage({ params, searchParams }: { params: Promise<{ employeeId: string }>; searchParams: Promise<{ week?: string }> }) {
    const [{ employeeId }, { week }] = await Promise.all([params, searchParams])
    const data = await getEmployeeAttendanceWeek(employeeId, week)
    if (!data) notFound()
    const w = data.week
    const base = `/hr/attendance/${data.employee.id}?week=`
    return (
        <div className="mx-auto max-w-5xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to attendance">
                        <Link href="/hr/attendance"><ArrowLeft className="h-4 w-4" /></Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold">{data.employee.name}</h1>
                        <p className="text-xs text-muted-foreground">{data.employee.number}{w.shift ? ` · ${w.shift.name} shift, ${w.shift.startTime}–${w.shift.endTime}` : ""}</p>
                    </div>
                </div>
                <nav aria-label="Week" className="flex items-center gap-1 text-sm">
                    <Link href={base + shift(w.from, -7)} className="rounded-md p-1.5 hover:bg-muted" aria-label="Previous week"><ChevronLeft className="h-4 w-4" /></Link>
                    <span className="text-center font-medium tabular-nums">{formatDocDate(w.from)} – {formatDocDate(w.to)}</span>
                    <Link href={base + shift(w.from, 7)} className="rounded-md p-1.5 hover:bg-muted" aria-label="Next week"><ChevronRight className="h-4 w-4" /></Link>
                </nav>
            </div>
            <AttendanceWeekView days={w.days} summary={w.summary} today={w.today} />
        </div>
    )
}
