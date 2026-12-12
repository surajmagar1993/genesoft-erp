import { notFound, redirect } from "next/navigation"
import { timesheetWeekOf } from "@/app/actions/timesheets"

export const metadata = { title: "Timesheet | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** Approvals and notifications link to a timesheet by id: show its week */
export default async function TimesheetByIdPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const res = await timesheetWeekOf(id)
    if (!res.success || !res.data) notFound()
    redirect(`/projects/timesheets?employee=${res.data.employeeId}&week=${res.data.week}`)
}
