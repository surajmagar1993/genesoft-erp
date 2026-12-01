import Link from "next/link"
import { checklistSummary } from "@/app/actions/hr/checklists"
import { ChecklistSummary } from "@/components/hr/checklist-summary"
import { canManageHR } from "../settings/leave-types/can-manage"

export const dynamic = "force-dynamic"
export const metadata = { title: "Onboarding | Genesoft ERP" }

/** Full HR: everyone being onboarded, with progress and overdue tasks; finished in the last 90 days below */
export default async function OnboardingPage() {
    const manager = await canManageHR()
    const res = manager ? await checklistSummary("ONBOARDING") : null
    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Onboarding</h1>
                <p className="text-sm text-muted-foreground">Start onboarding from an employee&apos;s page. Tasks and who ticks them come from <Link href="/hr/settings/checklists" className="text-primary underline-offset-4 hover:underline">your checklists</Link>.</p>
            </div>
            {!manager ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Onboarding is managed by people with Full HR access. Your own tasks are in My Space.</p>
            ) : !res?.success ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res?.error ?? "Onboarding couldn't be loaded."}</p>
            ) : (
                <ChecklistSummary rows={res.data.rows} empty="Nobody is being onboarded." />
            )}
        </div>
    )
}
