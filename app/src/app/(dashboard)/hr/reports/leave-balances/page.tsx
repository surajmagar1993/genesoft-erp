import { getTenantManagerId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { leaveBalanceReport } from "@/lib/report-hr"
import { ReportShell } from "@/components/reports/report-shell"

export const metadata = { title: "Leave balances | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function LeaveBalanceReportPage() {
    const tenantId = await getTenantManagerId("hr")
    const { today } = await businessToday(tenantId)
    const r = await leaveBalanceReport(tenantId, today)
    return (
        <ReportShell
            title="Leave balances"
            description={`Every current employee and leave type for the leave year starting ${r.year}-${String(r.startMonth).padStart(2, "0")}: allowance, taken, waiting for approval and left.`}
            columns={[{ key: "employee", label: "Employee" }, { key: "number", label: "No." }, { key: "leaveType", label: "Leave type" }, { key: "total", label: "Allowance", kind: "number" }, { key: "used", label: "Taken", kind: "number" }, { key: "pending", label: "Waiting", kind: "number" }, { key: "available", label: "Left", kind: "number" }]}
            rows={r.rows.map((x) => ({ ...x }))}
            currency=""
            csvName={`leave-balances-${today}`}
            empty="No employees or leave types yet."
        />
    )
}
