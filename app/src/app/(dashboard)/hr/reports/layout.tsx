import type { ReactNode } from "react"
import { ModuleGate } from "@/components/auth/module-gate"
import { canManageHR } from "../settings/leave-types/can-manage"

/** HR reports: Full HR access (owner decision 2026-12-01); each page checks it again on the server */
export default async function Layout({ children }: { children: ReactNode }) {
    const allowed = await canManageHR()
    return (
        <ModuleGate module="hr">
            {allowed ? children : (
                <div className="mx-auto max-w-xl rounded-lg border bg-card p-6 text-sm">
                    <h1 className="text-base font-semibold">HR reports</h1>
                    <p className="mt-1 text-muted-foreground">These reports are for managers with Full HR access. Ask your workspace admin if you need them.</p>
                </div>
            )}
        </ModuleGate>
    )
}
