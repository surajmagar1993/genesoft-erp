import Link from "next/link"
import { ArrowLeft, Plus } from "lucide-react"
import { getLeaveTypes } from "@/app/actions/hr/leave-types"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AddSuggestedButton } from "./add-suggested-button"
import { canManageHR } from "./can-manage"

export const dynamic = "force-dynamic"
export const metadata = { title: "Leave Types | Genesoft ERP" }

export default async function LeaveTypesPage() {
    const [{ types, policies }, canEdit] = await Promise.all([getLeaveTypes(), canManageHR()])
    return (
        <div className="mx-auto max-w-5xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to HR settings">
                        <Link href="/hr/settings"><ArrowLeft className="h-4 w-4" /></Link>
                    </Button>
                    <h1 className="text-xl font-semibold">Leave types</h1>
                </div>
                {canEdit && (
                    <div className="flex flex-wrap gap-2">
                        <AddSuggestedButton />
                        <Button asChild size="sm"><Link href="/hr/settings/leave-types/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New leave type</Link></Button>
                    </div>
                )}
            </div>
            {!policies && (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                    Yearly allowances, carry forward and balances come with leave policies, which aren&apos;t in your plan. Your people can still ask for leave by type.
                </p>
            )}
            {types.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center">
                    <p className="font-semibold">No leave types yet</p>
                    <p className="mt-1 text-sm text-muted-foreground">Add the kinds of leave your people can ask for, or start from the suggested ones for your country and set their allowances.</p>
                </div>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Leave type</TableHead>
                                <TableHead>Paid</TableHead>
                                {policies && <TableHead className="text-right">Days a year</TableHead>}
                                {policies && <TableHead className="text-right">Carry forward</TableHead>}
                                <TableHead>Half days</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Requests</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {types.map((t) => (
                                <TableRow key={t.id}>
                                    <TableCell>
                                        <Link href={`/hr/settings/leave-types/${t.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{t.name}</Link>
                                        <span className="ml-2 text-xs text-muted-foreground">{t.code}</span>
                                    </TableCell>
                                    <TableCell>{t.isPaid ? "Paid" : "Unpaid"}</TableCell>
                                    {policies && <TableCell className="text-right tabular-nums">{t.isPaid ? `${t.yearlyDays}${t.accrual === "MONTHLY" ? " (monthly)" : ""}` : "—"}</TableCell>}
                                    {policies && <TableCell className="text-right tabular-nums">{t.isPaid && t.carryForwardDays ? t.carryForwardDays : "—"}</TableCell>}
                                    <TableCell>{t.allowHalfDay ? "Allowed" : "No"}</TableCell>
                                    <TableCell className={t.isActive ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>{t.isActive ? "Active" : "Off"}</TableCell>
                                    <TableCell className="text-right tabular-nums">{t.used}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
