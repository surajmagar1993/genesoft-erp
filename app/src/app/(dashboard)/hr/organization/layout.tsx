import type { ReactNode } from "react"
import { PlanGate } from "@/components/auth/plan-gate"

/** Open to every member (no module access needed), but only when the plan includes HR */
export default function Layout({ children }: { children: ReactNode }) {
    return <PlanGate feature="hr">{children}</PlanGate>
}
