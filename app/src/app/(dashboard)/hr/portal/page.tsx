import React from "react"
import { getEmployeePortalData } from "@/app/actions/hr/portal"
import { PortalClient } from "./portal-client"
import { Card, CardContent } from "@/components/ui/card"
import { UserX } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { getTenantId } from "@/lib/get-tenant-id"
import { getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"
import { findOwnEmployeeId } from "@/lib/employee-access"
import { businessToday } from "@/lib/attendance"
import { canManageHR } from "../settings/leave-types/can-manage"

export const metadata = { title: "My space | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function EmployeePortalPage() {
    const data = await getEmployeePortalData()

    if (!data) {
        return (
            <div className="p-8 max-w-2xl mx-auto text-center space-y-4">
                <Card className="p-8 border-dashed">
                    <CardContent className="space-y-4 pt-4">
                        <div className="h-12 w-12 rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
                            <UserX className="h-6 w-6" />
                        </div>
                        <h1 className="text-xl font-semibold text-foreground">No employee profile linked</h1>
                        <p className="text-sm text-muted-foreground">
                            Your logged-in user account is not currently linked to an active staff member in the Employee Directory.
                        </p>
                        <div className="pt-2">
                            <Link href="/hr">
                                <Button>Go to employee directory</Button>
                            </Link>
                        </div>
                    </CardContent>
                </Card>
            </div>
        )
    }

    const tenantId = await getTenantId()
    const [plan, config] = await Promise.all([getEffectivePlan(tenantId), getPlanConfig()])
    const [manager, ownId, { today }] = await Promise.all([canManageHR(), findOwnEmployeeId(tenantId), businessToday(tenantId)])
    const files = planAllows(config, plan.tier, "hr") && planAllows(config, plan.tier, "lifecycle") ? { manager, ownId, today } : null
    return <PortalClient initialData={data} files={files} />
}
