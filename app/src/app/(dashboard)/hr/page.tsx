import { getHROverview } from "@/app/actions/hr"
import { getPayrollOverview } from "@/app/actions/payroll"
import { HRClient } from "./hr-client"
import { getMyAccess } from "@/lib/get-tenant-id"
import { ModuleGate } from "@/components/auth/module-gate"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "HR & Workforce Management | Genesoft ERP",
    description: "Employee directory, organizational departments, job designations, attendance rosters, leave approvals, and payroll.",
}

export default function HRPage() {
    // /hr/portal (self-service) is open to everyone, so HR is gated here rather than in a layout
    return (
        <ModuleGate module="hr">
            <HRContent />
        </ModuleGate>
    )
}

async function HRContent() {
    const [overviewData, payrollData, { planModules }] = await Promise.all([
        getHROverview(),
        // Payroll needs payroll access; others get the HR page without it
        getPayrollOverview().catch(() => undefined),
        getMyAccess(),
    ])

    return <HRClient initialData={overviewData} payrollData={payrollData} parts={{ performance: planModules.performance !== false, recruitment: planModules.recruitment !== false }} />
}

