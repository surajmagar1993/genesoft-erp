import Link from "next/link"
import { BarChart3 } from "lucide-react"
import { getMyAccess } from "@/lib/get-tenant-id"
import { atLeast } from "@/lib/access"
import { REPORT_GROUPS } from "@/lib/report-catalog"

export const metadata = { title: "All reports | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** Every report this member can open, by group (Phase 4) */
export default async function ReportsHomePage() {
    // The access map already gives admins everything their plan includes, and NONE for modules it leaves out
    const { access } = await getMyAccess()
    const can = (module: keyof typeof access, min: Parameters<typeof atLeast>[1]) => atLeast(access[module], min)
    const groups = REPORT_GROUPS.map((g) => ({ ...g, reports: g.reports.filter((r) => can(r.module, r.min)) })).filter((g) => g.reports.length)
    return (
        <div className="mx-auto max-w-5xl space-y-6">
            <div>
                <h1 className="flex items-center gap-2 text-xl font-semibold"><BarChart3 className="h-5 w-5" aria-hidden="true" /> Reports</h1>
                <p className="text-sm text-muted-foreground">Each report downloads as CSV and prints as a clean page.</p>
            </div>
            {groups.length === 0 ? (
                <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">You don&apos;t have access to any reports yet. Ask your workspace admin.</p>
            ) : (
                groups.map((g) => (
                    <section key={g.group} aria-labelledby={`g-${g.group}`} className="space-y-2">
                        <h2 id={`g-${g.group}`} className="text-sm font-semibold  text-muted-foreground">{g.group}</h2>
                        <ul className="grid gap-2 sm:grid-cols-2">
                            {g.reports.map((r) => (
                                <li key={r.href}>
                                    <Link href={r.href} className="block h-full rounded-lg border bg-card p-3 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
                                        <span className="block text-sm font-semibold text-primary">{r.title}</span>
                                        <span className="block text-xs text-muted-foreground">{r.description}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))
            )}
        </div>
    )
}
