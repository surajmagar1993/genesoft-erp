"use client"

import { useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CalendarPlus, ClipboardList, PackageCheck, XCircle } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { RequireRole } from "@/components/auth/role-context"
import { confirmAction } from "@/components/confirm-dialog"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"
import { NEXT_PERIOD_LEAD_DAYS } from "@/lib/rental-period"
import { billRentalNextPeriod, cancelRentalInvoiceById, type RentalInvoiceUnit } from "@/app/actions/rental-invoices"

export interface RentalUnitsData {
    units: RentalInvoiceUnit[]
    next: { id: string; invoiceNumber: string; status: string } | null
    canBillNext: boolean
    canCancel: boolean
}

const day = (d: string | null) =>
    d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" }) : "—"

const STATE: Record<RentalInvoiceUnit["state"], string> = { out: "With the customer", back: "Returned", waiting: "Not sent out" }

/**
 * A rental invoice's units and where each is now, with Bill next period and Cancel (RENTAL_INVOICES_PLAN.md Step 4).
 * `kind` RENTAL_CHARGES has no units: only Cancel.
 */
export function RentalUnitsCard({ invoiceId, invoiceNumber, kind, issued, data, basePath }: { invoiceId: string; invoiceNumber: string; kind: "RENTAL" | "RENTAL_CHARGES"; issued: boolean; data: RentalUnitsData | null; basePath: string }) {
    const router = useRouter()
    const [pending, startTransition] = useTransition()
    const canCancel = kind === "RENTAL_CHARGES" ? issued : !!data?.canCancel

    const billNext = () =>
        startTransition(async () => {
            try {
                const saved = unwrap(await billRentalNextPeriod(invoiceId))
                toast.success(`${saved.invoiceNumber} saved as a draft for the next period`)
                router.push(`${basePath}/${saved.id}`)
            } catch (e) {
                toast.error(errorMessage(e))
            }
        })

    const cancel = async () => {
        const ok = await confirmAction({
            title: `Cancel ${invoiceNumber}?`,
            description: kind === "RENTAL_CHARGES"
                ? "The charges come off the customer's statement and out of your books."
                : "Use this only for a rental entered by mistake. Its units come back into stock and are free to rent, and it comes off the customer's statement and out of your books.",
            confirmLabel: "Cancel invoice",
            destructive: true,
        })
        if (!ok) return
        startTransition(async () => {
            try {
                unwrap(await cancelRentalInvoiceById(invoiceId))
                toast.success(`${invoiceNumber} cancelled`)
                router.refresh()
            } catch (e) {
                toast.error(errorMessage(e))
            }
        })
    }

    return (
        <section aria-labelledby="rental-units-heading" className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="rental-units-heading" className="text-sm font-semibold">{kind === "RENTAL" ? `Units on this rental (${data?.units.length ?? 0})` : "Rental charges"}</h2>
                <div className="flex flex-wrap gap-2">
                    {kind === "RENTAL" && data?.units.some((u) => u.state === "out") && (
                        <Button asChild size="sm" variant="outline">
                            <Link href={`/sales/rental/returns/new?invoiceId=${invoiceId}`}><PackageCheck className="mr-1.5 h-4 w-4" aria-hidden="true" /> Receive units back</Link>
                        </Button>
                    )}
                    {kind === "RENTAL" && issued && (
                        <Button asChild size="sm" variant="outline">
                            <Link href={`/sales/rental/invoices/${invoiceId}/delivery-note`}><ClipboardList className="mr-1.5 h-4 w-4" aria-hidden="true" /> Delivery note</Link>
                        </Button>
                    )}
                    {kind === "RENTAL" && data?.canBillNext && (
                        <Button size="sm" variant="outline" disabled={pending} onClick={billNext}>
                            <CalendarPlus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Bill next period
                        </Button>
                    )}
                    {canCancel && (
                        <RequireRole min="MANAGER">
                            <Button size="sm" variant="outline" disabled={pending} onClick={cancel}>
                                <XCircle className="mr-1.5 h-4 w-4" aria-hidden="true" /> Cancel invoice
                            </Button>
                        </RequireRole>
                    )}
                </div>
            </div>
            {kind === "RENTAL" && data?.canBillNext && (
                <p className="text-sm text-muted-foreground">The next period is made as a draft for you to check {NEXT_PERIOD_LEAD_DAYS} days before this one ends, or bill it now.</p>
            )}
            {data?.next && (
                <p className="text-sm text-muted-foreground">
                    Next period billed on <Link className="font-medium text-foreground underline underline-offset-2" href={`${basePath}/${data.next.id}`}>{data.next.invoiceNumber}</Link>{data.next.status === "DRAFT" ? " (draft)" : ""}.
                </p>
            )}
            {kind === "RENTAL" && data && data.units.length > 0 && (
                // Long rentals scroll inside the card, so the invoice below stays near; focusable to scroll by keyboard
                <div className="max-h-80 overflow-auto rounded-md border" tabIndex={0} role="region" aria-label={`Units on ${invoiceNumber}`}>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Unit</TableHead>
                                <TableHead>Item</TableHead>
                                <TableHead>Where it is</TableHead>
                                <TableHead>Paid until</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.units.map((u) => (
                                <TableRow key={u.assetId}>
                                    <TableCell className="whitespace-nowrap">{u.label}</TableCell>
                                    <TableCell>{u.name}</TableCell>
                                    <TableCell className="whitespace-nowrap">{u.state === "back" ? `Returned ${day(u.returnedOn)}` : STATE[u.state]}</TableCell>
                                    <TableCell className="whitespace-nowrap tabular-nums">{day(u.paidUntil)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
            {kind === "RENTAL" && !issued && <p className="text-sm text-muted-foreground">These units go out when the invoice is issued (Send or Mark as sent).</p>}
        </section>
    )
}
