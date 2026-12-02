import { getTimesheetWeek } from "@/app/actions/timesheets"
import { TimesheetWeekView } from "./timesheet-week"

export const dynamic = "force-dynamic"
export const metadata = { title: "Timesheet | Genesoft ERP" }

export default async function TimesheetPage({ searchParams }: { searchParams: Promise<{ employee?: string; week?: string }> }) {
    const { employee, week } = await searchParams
    const res = await getTimesheetWeek(employee, week)
    return (
        <div className="mx-auto max-w-5xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Timesheet</h1>
                <p className="text-sm text-muted-foreground">One person&apos;s project time for a week, Monday to Sunday. Submit the week when it&apos;s complete; once submitted or approved its hours can&apos;t change.</p>
            </div>
            {!res.success ? <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res.error}</p> : <TimesheetWeekView data={res.data} />}
        </div>
    )
}
