import { getTenantManagerId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { ATTENDANCE_MARKS, attendanceRegister } from "@/lib/report-hr"
import { ReportShell, type ReportColumn } from "@/components/reports/report-shell"
import { ReportFilters, SelectFilter } from "@/components/reports/report-filters"
import { recentMonths } from "../months"

export const metadata = { title: "Attendance register | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** Muster roll: everyone employed in the month, one mark per day, and the month's totals */
export default async function AttendanceRegisterPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
    const tenantId = await getTenantManagerId("hr")
    const sp = await searchParams
    const { today } = await businessToday(tenantId)
    const months = recentMonths(today, 24)
    const month = months.some((m) => m.value === sp.month) ? sp.month! : months[0].value
    const r = await attendanceRegister(tenantId, month)
    const columns: ReportColumn[] = [
        { key: "employee", label: "Employee" },
        ...r.days.map((d) => ({ key: d, label: String(Number(d.slice(8))) })),
        { key: "present", label: "Present", kind: "number" }, { key: "paidLeave", label: "Paid leave", kind: "number" },
        { key: "unpaidLeave", label: "Unpaid leave", kind: "number" }, { key: "absent", label: "Absent", kind: "number" }, { key: "payable", label: "Payable days", kind: "number" },
    ]
    return (
        <ReportShell
            title="Attendance register"
            description={`${months.find((m) => m.value === month)!.label}. ${ATTENDANCE_MARKS}.`}
            filters={<ReportFilters><SelectFilter name="month" label="Month" value={month} options={months} /></ReportFilters>}
            columns={columns}
            rows={r.rows.map((x) => ({ employee: `${x.employee} (${x.number})`, ...x.marks, present: x.present, paidLeave: x.paidLeave, unpaidLeave: x.unpaidLeave, absent: x.absent, payable: x.payable }))}
            currency=""
            csvName={`attendance-register-${month}`}
            empty="Nobody was employed in this month."
        />
    )
}
