import Link from "next/link"
import { ArrowLeft, Plus } from "lucide-react"
import { listLetterTemplates } from "@/app/actions/hr/letters"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { canManageHR } from "../leave-types/can-manage"
import { AddStartersButton } from "./template-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Letter templates | Genesoft ERP" }

/** The business's letter wording (Full HR) */
export default async function LetterTemplatesPage() {
    const manager = await canManageHR()
    const res = manager ? await listLetterTemplates() : null
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to HR settings"><Link href="/hr/settings"><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <h1 className="text-xl font-semibold">Letter templates</h1>
                </div>
                {manager && (
                    <div className="flex flex-wrap gap-2">
                        <AddStartersButton />
                        <Button asChild size="sm"><Link href="/hr/settings/letters/new"><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> New template</Link></Button>
                    </div>
                )}
            </div>
            {!manager ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Letter templates are managed by people with Full HR access.</p>
            ) : !res?.success ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res?.error ?? "The templates couldn't be loaded."}</p>
            ) : res.data.length === 0 ? (
                <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No templates yet. Add the starter templates (offer, appointment, salary revision, relieving, experience and address proof) and edit their wording, or write your own.</p>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader><TableRow><TableHead>Template</TableHead><TableHead>Kind</TableHead><TableHead className="text-right">Fields</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {res.data.map((t) => (
                                <TableRow key={t.id}>
                                    <TableCell><Link href={`/hr/settings/letters/${t.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{t.title}</Link></TableCell>
                                    <TableCell>{t.kindLabel}</TableCell>
                                    <TableCell className="text-right tabular-nums">{t.fields.length}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
