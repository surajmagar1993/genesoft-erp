import Link from "next/link"
import { getCompOffRequests } from "@/app/actions/hr/comp-off"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDocDate } from "../../sales/invoices/invoice-status"
import { canManageHR } from "../settings/leave-types/can-manage"
import { DecideButtons } from "./decide-buttons"

export const dynamic = "force-dynamic"
export const metadata = { title: "Comp-off | Genesoft ERP" }

const TONE: Record<string, string> = { PENDING: "text-amber-700 dark:text-amber-400", APPROVED: "text-emerald-700 dark:text-emerald-400", REJECTED: "text-muted-foreground" }
const LABEL: Record<string, string> = { PENDING: "Waiting", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled" }

/** Comp-off requests (weekends and holidays worked); managers approve them into the comp-off leave type */
export default async function CompOffPage() {
    const [{ rows, configured }, canEdit] = await Promise.all([getCompOffRequests(), canManageHR()])
    return (
        <div className="mx-auto max-w-5xl space-y-4">
            <h1 className="text-xl font-semibold">Comp-off</h1>
            {!configured && (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                    Comp-off isn&apos;t set up yet. Choose the leave type it is added to in <Link href="/hr/settings/work-week" className="font-medium text-primary underline-offset-4 hover:underline">HR settings → Work week</Link>.
                </p>
            )}
            <p className="text-sm text-muted-foreground">People ask for comp-off from the Employee Portal for a weekend or holiday they worked. Approving it adds the days to their balance.</p>
            {rows.length === 0 ? (
                <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No comp-off requests yet.</p>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Employee</TableHead>
                                <TableHead>Day worked</TableHead>
                                <TableHead className="text-right">Days</TableHead>
                                <TableHead>What they worked on</TableHead>
                                <TableHead>Status</TableHead>
                                {canEdit && <TableHead><span className="sr-only">Decide</span></TableHead>}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((r) => (
                                <TableRow key={r.id}>
                                    <TableCell className="font-medium">{r.employeeName}</TableCell>
                                    <TableCell className="tabular-nums">{formatDocDate(r.workedOn)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{r.days}</TableCell>
                                    <TableCell className="max-w-xs whitespace-normal">{r.reason}</TableCell>
                                    <TableCell className={TONE[r.status] ?? ""}>{LABEL[r.status] ?? r.status}</TableCell>
                                    {canEdit && <TableCell className="text-right">{r.status === "PENDING" && <DecideButtons id={r.id} name={r.employeeName} />}</TableCell>}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
