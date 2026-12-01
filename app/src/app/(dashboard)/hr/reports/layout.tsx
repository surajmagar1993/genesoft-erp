import type { ReactNode } from "react"
import { ModuleGate } from "@/components/auth/module-gate"

/** HR reports: Full HR access (owner decision 2026-12-01); each page checks it again on the server */
export default function Layout({ children }: { children: ReactNode }) {
    return <ModuleGate module="hr">{children}</ModuleGate>
}
