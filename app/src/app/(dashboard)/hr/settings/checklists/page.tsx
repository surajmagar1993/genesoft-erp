import Link from "next/link"
import { ArrowLeft, Plus } from "lucide-react"
import { listChecklistTemplates } from "@/app/actions/hr/checklists"
import { TASK_OWNERS } from "@/lib/checklists"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { canManageHR } from "../leave-types/can-manage"
import { AddStarterChecklistsButton } from "./checklist-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Checklists | Genesoft ERP" }

/** The business's onboarding and offboarding task lists (Full HR) */
export default async function ChecklistsPage() {
    const manager = await canManageHR()
    const res = manager ? await listChecklistTemplates() : null
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to HR settings"><Link href="/hr/settings"><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <h1 className="text-xl font-semibold">Onboarding and offboarding checklists</h1>
                </div>
                {manager && (
                    <div className="flex flex-wrap gap-2">
                        <AddStarterChecklistsButton />
                        <Button asChild size="sm"><Link href="/hr/settings/checklists/new"><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> New checklist</Link></Button>
                    </div>
                )}
            </div>
            {!manager ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Checklists are managed by people with Full HR access.</p>
            ) : !res?.success ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res?.error ?? "The checklists couldn't be loaded."}</p>
            ) : res.data.length === 0 ? (
                <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No checklists yet. Add the starter onboarding and offboarding lists and edit them, or write your own. Each task is ticked by HR, the person&apos;s manager or the person.</p>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader><TableRow><TableHead>Checklist</TableHead><TableHead>For</TableHead><TableHead>Tasks</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {res.data.map((t) => (
                                <TableRow key={t.id}>
                                    <TableCell><Link href={`/hr/settings/checklists/${t.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{t.name}</Link></TableCell>
                                    <TableCell>{t.kindLabel}</TableCell>
                                    <TableCell className="text-muted-foreground">{(Object.keys(TASK_OWNERS) as (keyof typeof TASK_OWNERS)[]).map((o) => { const n = t.items.filter((i) => i.owner === o).length; return n ? `${n} ${o === "HR" ? "HR" : TASK_OWNERS[o].toLowerCase()}` : null }).filter(Boolean).join(" · ")}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
