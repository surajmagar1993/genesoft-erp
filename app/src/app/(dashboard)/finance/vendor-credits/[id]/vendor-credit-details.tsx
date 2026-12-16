"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Ban, Banknote, FileCheck2 } from "lucide-react"
import { toast } from "sonner"
import { applyVendorCredit, recordVendorCreditRefund, voidVendorCredit, type VendorCreditDetail } from "@/app/actions/finance/vendor-credits"
import { StatusPill } from "@/components/documents/status-pill"
import { RequireRole } from "@/components/auth/role-context"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { unwrap } from "@/lib/action-result"
import { formatCurrency } from "@/lib/utils"
import { formatDocDate } from "../../../sales/invoices/invoice-status"
import { VENDOR_CREDIT_STATUS } from "../vendor-credit-status"

const METHODS: [string, string][] = [["BANK_TRANSFER", "Bank transfer"], ["CASH", "Cash"], ["CHEQUE", "Cheque"], ["UPI", "UPI"], ["CREDIT_CARD", "Credit card"], ["DEBIT_CARD", "Debit card"], ["OTHER", "Other"]]
const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10) }

/** One vendor credit: what's left, where it was used, and using it on a bill or recording the supplier's refund */
export function VendorCreditDetails({ credit, listQuery }: { credit: VendorCreditDetail; listQuery: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [dialog, setDialog] = useState<"apply" | "refund" | null>(null)
    const money = (n: number) => formatCurrency(n, credit.currency)
    const back = `/finance/vendor-credits${listQuery ? `?${listQuery}` : ""}`
    const status = VENDOR_CREDIT_STATUS[credit.status] ?? VENDOR_CREDIT_STATUS.OPEN
    const canUse = credit.status === "OPEN" && credit.remaining > 0
    const canVoid = credit.status !== "VOID" && credit.used === 0 && credit.refunded === 0
    const [apply, setApply] = useState({ billId: "", amount: "" })
    const [refund, setRefund] = useState({ amount: "", date: localToday(), method: "BANK_TRANSFER", reference: "" })

    const run = (fn: () => Promise<void>) => start(async () => {
        try {
            await fn()
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Something went wrong")
        }
    })
    const openApply = () => {
        const first = credit.openBills[0]
        setApply({ billId: first?.id ?? "", amount: first ? String(Math.min(first.due, credit.remaining)) : "" })
        setDialog("apply")
    }
    const voidIt = async () => {
        if (!(await confirmAction({ title: "Void vendor credit", description: `${credit.number} is voided and taken out of the books.`, confirmLabel: "Void", destructive: true }))) return
        run(async () => {
            unwrap(await voidVendorCredit(credit.id))
            toast.success("Vendor credit voided")
            router.refresh()
        })
    }

    return (
        <div className="space-y-4 pb-12">
            <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                        <Button asChild variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Back to vendor credits"><Link href={back}><ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link></Button>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-xl font-semibold tracking-tight">{credit.number}</h2>
                                <StatusPill label={status.label} tone={status.tone} />
                            </div>
                            <p className="mt-0.5 truncate text-sm text-muted-foreground">
                                {credit.vendor} · {formatDocDate(credit.date)}
                                {credit.vendorReference ? ` · their ref ${credit.vendorReference}` : ""}
                                {credit.bill ? <> · for <Link href={`/finance/bills/${credit.bill.id}`} className="text-primary underline underline-offset-4">{credit.bill.number}</Link></> : null}
                            </p>
                        </div>
                    </div>
                    <RequireRole min="MANAGER">
                        <div className="flex flex-wrap items-center gap-2">
                            {canVoid && <Button size="sm" variant="outline" disabled={pending} onClick={voidIt} className="text-destructive hover:bg-destructive/10"><Ban className="mr-1.5 h-4 w-4" aria-hidden="true" /> Void</Button>}
                            <Button size="sm" variant="outline" disabled={pending || !canUse} onClick={() => { setRefund({ amount: String(credit.remaining), date: localToday(), method: "BANK_TRANSFER", reference: "" }); setDialog("refund") }}>
                                <Banknote className="mr-1.5 h-4 w-4" aria-hidden="true" /> Refund received
                            </Button>
                            <Button size="sm" disabled={pending || !canUse || credit.openBills.length === 0} onClick={openApply} title={canUse && credit.openBills.length === 0 ? "The vendor has no unpaid bills in this currency" : undefined}>
                                <FileCheck2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Use on a bill
                            </Button>
                        </div>
                    </RequireRole>
                </div>
                <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-muted-foreground">Credit total</dt><dd className="text-base font-semibold tabular-nums">{money(credit.total)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Used on bills</dt><dd className="text-base font-semibold tabular-nums">{money(credit.used)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Refunded to you</dt><dd className="text-base font-semibold tabular-nums">{money(credit.refunded)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Credit left</dt><dd className="text-base font-semibold tabular-nums text-primary">{money(credit.status === "VOID" ? 0 : credit.remaining)}</dd></div>
                </dl>
            </div>

            {canUse && credit.openBills.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                    <p><span className="font-semibold">What&apos;s next? </span>{credit.vendor} has {credit.openBills.length} unpaid bill{credit.openBills.length === 1 ? "" : "s"}. Use the credit on one, or record their refund.</p>
                    <RequireRole min="MANAGER"><Button size="sm" disabled={pending} onClick={openApply}>Use on a bill</Button></RequireRole>
                </div>
            )}

            <section aria-labelledby="vc-lines" className="rounded-lg border bg-card">
                <h3 id="vc-lines" className="px-4 py-3 text-base font-semibold">Items</h3>
                <Table>
                    <TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="text-right">Qty</TableHead><TableHead className="text-right">Rate</TableHead><TableHead className="text-right">Tax</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                    <TableBody>
                        {credit.items.map((i, n) => (
                            <TableRow key={n}>
                                <TableCell className="font-medium">{i.description}</TableCell>
                                <TableCell className="text-right tabular-nums">{i.quantity}</TableCell>
                                <TableCell className="text-right tabular-nums">{money(i.unitPrice)}</TableCell>
                                <TableCell className="text-right tabular-nums">{i.taxRate}% · {money(i.taxAmount)}</TableCell>
                                <TableCell className="text-right tabular-nums">{money(i.total)}</TableCell>
                            </TableRow>
                        ))}
                        <TableRow className="border-t-2 font-semibold">
                            <TableCell colSpan={3} className="text-right">Subtotal {money(credit.subtotal)} · Tax {money(credit.taxAmount)}</TableCell>
                            <TableCell className="text-right">Total</TableCell>
                            <TableCell className="text-right tabular-nums">{money(credit.total)}</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            </section>

            <div className="grid gap-4 xl:grid-cols-2">
                <section aria-labelledby="vc-used" className="rounded-lg border bg-card">
                    <h3 id="vc-used" className="px-4 py-3 text-base font-semibold">Used on bills</h3>
                    {credit.applications.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">Not used yet.</p> : (
                        <Table>
                            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Bill</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {credit.applications.map((a) => (
                                    <TableRow key={a.id}>
                                        <TableCell>{formatDocDate(a.date)}</TableCell>
                                        <TableCell>{a.billId ? <Link href={`/finance/bills/${a.billId}`} className="font-medium text-primary underline-offset-4 hover:underline">{a.billNumber}</Link> : "—"}</TableCell>
                                        <TableCell className="text-right tabular-nums">{money(a.amount)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </section>
                <section aria-labelledby="vc-refunds" className="rounded-lg border bg-card">
                    <h3 id="vc-refunds" className="px-4 py-3 text-base font-semibold">Refunds received</h3>
                    {credit.refunds.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">No refunds.</p> : (
                        <Table>
                            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Method</TableHead><TableHead>Reference</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {credit.refunds.map((r) => (
                                    <TableRow key={r.id}>
                                        <TableCell>{formatDocDate(r.date)}</TableCell>
                                        <TableCell>{METHODS.find(([k]) => k === r.method)?.[1] ?? r.method}</TableCell>
                                        <TableCell>{r.reference || "—"}</TableCell>
                                        <TableCell className="text-right tabular-nums">{money(r.amount)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </section>
            </div>

            {credit.notes && (
                <section aria-labelledby="vc-notes" className="space-y-2 rounded-lg border bg-card p-4 text-sm">
                    <h3 id="vc-notes" className="text-base font-semibold">Notes</h3>
                    <p className="whitespace-pre-line">{credit.notes}</p>
                </section>
            )}

            <Dialog open={dialog === "apply"} onOpenChange={(o) => !o && setDialog(null)}>
                <DialogContent>
                    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await applyVendorCredit({ vendorCreditId: credit.id, billId: apply.billId, amount: Number(apply.amount) })); toast.success("Credit used on the bill"); setDialog(null); router.refresh() }) }}>
                        <DialogHeader>
                            <DialogTitle>Use credit on a bill</DialogTitle>
                            <DialogDescription>{money(credit.remaining)} of credit left. The bill&apos;s balance goes down by the amount you use; no money moves.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-2">
                            <Label htmlFor="vc-bill">Bill</Label>
                            <Select value={apply.billId} onValueChange={(v) => { const b = credit.openBills.find((x) => x.id === v); setApply({ billId: v, amount: b ? String(Math.min(b.due, credit.remaining)) : apply.amount }) }}>
                                <SelectTrigger id="vc-bill" className="w-full"><SelectValue placeholder="Choose an unpaid bill" /></SelectTrigger>
                                <SelectContent>{credit.openBills.map((b) => <SelectItem key={b.id} value={b.id}>{b.number} · {money(b.due)} due</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vc-apply-amount">Amount to use</Label>
                            <Input id="vc-apply-amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={credit.remaining} required value={apply.amount} onChange={(e) => setApply({ ...apply, amount: e.target.value })} />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
                            <Button type="submit" disabled={pending || !apply.billId}>Use credit</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={dialog === "refund"} onOpenChange={(o) => !o && setDialog(null)}>
                <DialogContent>
                    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await recordVendorCreditRefund({ vendorCreditId: credit.id, amount: Number(refund.amount), refundDate: refund.date, paymentMethod: refund.method, reference: refund.reference || undefined })); toast.success("Refund recorded"); setDialog(null); router.refresh() }) }}>
                        <DialogHeader>
                            <DialogTitle>Refund received</DialogTitle>
                            <DialogDescription>Record money {credit.vendor} paid back to you. Up to {money(credit.remaining)}.</DialogDescription>
                        </DialogHeader>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2"><Label htmlFor="vc-refund-amount">Amount</Label><Input id="vc-refund-amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={credit.remaining} required value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} /></div>
                            <div className="space-y-2"><Label htmlFor="vc-refund-date">Date</Label><Input id="vc-refund-date" type="date" required value={refund.date} onChange={(e) => setRefund({ ...refund, date: e.target.value })} /></div>
                            <div className="space-y-2">
                                <Label htmlFor="vc-refund-method">Received by</Label>
                                <Select value={refund.method} onValueChange={(v) => setRefund({ ...refund, method: v })}>
                                    <SelectTrigger id="vc-refund-method"><SelectValue /></SelectTrigger>
                                    <SelectContent>{METHODS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2"><Label htmlFor="vc-refund-ref">Reference</Label><Input id="vc-refund-ref" placeholder="Transaction or cheque number" value={refund.reference} onChange={(e) => setRefund({ ...refund, reference: e.target.value })} /></div>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
                            <Button type="submit" disabled={pending}>Record refund</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    )
}
