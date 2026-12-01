"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import { declineLetterRequest, type LetterRequestRow } from "@/app/actions/hr/letter-requests"
import { unwrap } from "@/lib/action-result"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

const date = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso)) // same on server and browser

/** Waiting requests (Issue / Decline), then answered ones. `templateFor`: kind → the template to start from */
export function LetterRequestsTable({ rows, templateFor }: { rows: LetterRequestRow[]; templateFor: Record<string, string> }) {
    const router = useRouter()
    const [declining, setDeclining] = useState<{ id: string; reason: string } | null>(null)
    const [busy, start] = useTransition()
    if (!rows.length) return <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">No letter requests yet.</p>

    const decline = () => declining && start(async () => {
        try {
            unwrap(await declineLetterRequest(declining.id, declining.reason))
            toast.success("Request declined")
            setDeclining(null)
            router.refresh()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The request couldn't be declined")
        }
    })

    return (
        <div className="rounded-lg border bg-card">
            <Table>
                <TableHeader><TableRow><TableHead>Employee</TableHead><TableHead>Letter</TableHead><TableHead>For</TableHead><TableHead>Asked</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                <TableBody>
                    {rows.map((r) => {
                        const tpl = templateFor[r.kind]
                        const issueHref = `/hr/employees/${r.employeeId}/letters/new?request=${r.id}${tpl ? `&template=${tpl}` : ""}`
                        return (
                            <TableRow key={r.id}>
                                <TableCell><Link href={`/hr/employees/${r.employeeId}`} className="font-medium text-primary underline-offset-4 hover:underline">{r.employee}</Link></TableCell>
                                <TableCell>{r.kindLabel}</TableCell>
                                <TableCell className="max-w-64 whitespace-normal">{r.purpose}</TableCell>
                                <TableCell className="tabular-nums">{date(r.requestedAt)}</TableCell>
                                <TableCell className="whitespace-normal">
                                    {r.status === "PENDING" ? (
                                        declining?.id === r.id ? (
                                            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); decline() }}>
                                                <Label htmlFor={`dr-${r.id}`} className="sr-only">Why it can&apos;t be issued</Label>
                                                <Input id={`dr-${r.id}`} className="h-8 w-48" autoFocus required maxLength={500} value={declining.reason} onChange={(e) => setDeclining({ id: r.id, reason: e.target.value })} placeholder="Why it can't be issued" />
                                                <Button type="submit" size="sm" variant="outline" disabled={busy}>Decline</Button>
                                                <Button type="button" size="sm" variant="ghost" onClick={() => setDeclining(null)}>Cancel</Button>
                                            </form>
                                        ) : (
                                            <div className="flex flex-wrap gap-2">
                                                <Button asChild size="sm"><Link href={issueHref}>Issue</Link></Button>
                                                <Button size="sm" variant="ghost" onClick={() => setDeclining({ id: r.id, reason: "" })}>Decline</Button>
                                            </div>
                                        )
                                    ) : r.status === "ISSUED" ? (
                                        r.letterId ? <Link href={`/hr/portal/letters/${r.letterId}`} className="text-primary underline-offset-4 hover:underline">Issued</Link> : "Issued"
                                    ) : (
                                        <span className="text-muted-foreground">Declined: {r.declineReason}</span>
                                    )}
                                </TableCell>
                            </TableRow>
                        )
                    })}
                </TableBody>
            </Table>
        </div>
    )
}
