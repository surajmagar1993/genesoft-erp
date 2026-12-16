"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Ban, Banknote, Download, FileCheck2, Mail } from "lucide-react"
import { toast } from "sonner"
import { applyCreditToInvoice, recordCreditNoteRefund, sendCreditNoteEmail, voidCreditNote, type CreditNoteDetail } from "@/app/actions/sales/credit-notes"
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
import { formatDocDate } from "../../invoices/invoice-status"
import { CREDIT_NOTE_REASON, CREDIT_NOTE_STATUS } from "../credit-note-status"

const today = () => new Date().toISOString().slice(0, 10)
const METHODS: [string, string][] = [["BANK_TRANSFER", "Bank transfer"], ["CASH", "Cash"], ["CHEQUE", "Cheque"], ["UPI", "UPI"], ["CREDIT_CARD", "Credit card"], ["DEBIT_CARD", "Debit card"], ["OTHER", "Other"]]

/** One credit note: what's left, where it was used, and using or refunding the rest */
export default function CreditNoteDetailsClient({ note, listQuery }: { note: CreditNoteDetail; listQuery: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [dialog, setDialog] = useState<"apply" | "refund" | null>(null)
    const money = (n: number) => formatCurrency(n, note.currencyCode)
    const back = `/sales/credit-notes${listQuery ? `?${listQuery}` : ""}`
    const status = CREDIT_NOTE_STATUS[note.status] ?? CREDIT_NOTE_STATUS.ISSUED
    const refunded = note.refunds.reduce((s, r) => s + r.amount, 0)
    // allocatedAmount counts both uses and refunds (the stored figure, also right for older notes without use records)
    const usedOnInvoices = Math.max(0, note.allocatedAmount - refunded)
    const canUse = note.status === "ISSUED" && note.remainingBalance > 0
    // The server refuses to void a note that was used or refunded
    const canVoid = note.status !== "VOID" && note.allocatedAmount === 0 && note.refunds.length === 0
    // Only invoices in the note's currency can take its credit
    const invoices = note.openInvoices.filter((i) => i.currencyCode === note.currencyCode)

    const [apply, setApply] = useState({ invoiceId: "", amount: "" })
    const [refund, setRefund] = useState({ amount: "", date: today(), method: "BANK_TRANSFER", reference: "" })

    const run = (fn: () => Promise<void>) => start(async () => {
        try {
            await fn()
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Something went wrong")
        }
    })

    const openApply = () => {
        const first = invoices[0]
        setApply({ invoiceId: first?.id ?? "", amount: first ? String(Math.min(first.balanceDue, note.remainingBalance)) : "" })
        setDialog("apply")
    }
    const submitApply = (e: React.FormEvent) => {
        e.preventDefault()
        run(async () => {
            unwrap(await applyCreditToInvoice({ creditNoteId: note.id, invoiceId: apply.invoiceId, amount: Number(apply.amount) }))
            toast.success("Credit used on the invoice")
            setDialog(null)
            router.refresh()
        })
    }
    const emailNote = async () => {
        if (!(await confirmAction({ title: "Email credit note", description: `Credit note ${note.creditNoteNumber} is emailed to ${note.contactName} as a PDF.`, confirmLabel: "Send" }))) return
        run(async () => {
            const { to } = unwrap(await sendCreditNoteEmail(note.id))
            toast.success(`Credit note sent to ${to}`)
        })
    }
    const submitRefund = (e: React.FormEvent) => {
        e.preventDefault()
        run(async () => {
            unwrap(await recordCreditNoteRefund({ creditNoteId: note.id, amount: Number(refund.amount), refundDate: refund.date, paymentMethod: refund.method, reference: refund.reference || undefined }))
            toast.success("Refund recorded")
            setDialog(null)
            router.refresh()
        })
    }
    // Ask first, outside the transition: a dialog opened inside one would wait for it to finish
    const voidNote = async () => {
        if (!(await confirmAction({ title: "Void credit note", description: `Credit note ${note.creditNoteNumber} is voided: its credit is cancelled and returned stock is taken back out.`, confirmLabel: "Void", destructive: true }))) return
        run(async () => {
            unwrap(await voidCreditNote(note.id))
            toast.success("Credit note voided")
            router.refresh()
        })
    }

    return (
        <div className="space-y-4 pb-12">
            <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                        <Button asChild variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Back to credit notes">
                            <Link href={back}><ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link>
                        </Button>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-xl font-semibold tracking-tight">{note.creditNoteNumber}</h2>
                                <StatusPill label={status.label} tone={status.tone} />
                            </div>
                            <p className="mt-0.5 truncate text-sm text-muted-foreground">
                                <Link href={`/crm/contacts/${note.contactId}`} className="underline-offset-4 hover:underline">{note.contactName}</Link>
                                {" · "}{CREDIT_NOTE_REASON[note.reason] ?? note.reason}
                                {note.invoiceId ? <> · for <Link href={`/sales/invoices/${note.invoiceId}`} className="text-primary underline-offset-4 hover:underline">{note.invoiceNumber}</Link></> : null}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild size="sm" variant="outline">
                            <a href={`/api/credit-notes/${note.id}/pdf`} download><Download className="mr-1.5 h-4 w-4" aria-hidden="true" /> PDF</a>
                        </Button>
                    <RequireRole min="MANAGER">
                        <div className="flex flex-wrap items-center gap-2">
                            {note.status !== "VOID" ? (
                                <Button size="sm" variant="outline" disabled={pending} onClick={emailNote}>
                                    <Mail className="mr-1.5 h-4 w-4" aria-hidden="true" /> Email
                                </Button>
                            ) : null}
                            {canVoid ? (
                                <Button size="sm" variant="outline" disabled={pending} onClick={voidNote} className="text-destructive hover:bg-destructive/10">
                                    <Ban className="mr-1.5 h-4 w-4" aria-hidden="true" /> Void
                                </Button>
                            ) : null}
                            <Button size="sm" variant="outline" disabled={pending || !canUse} onClick={() => { setRefund({ amount: String(note.remainingBalance), date: today(), method: "BANK_TRANSFER", reference: "" }); setDialog("refund") }}>
                                <Banknote className="mr-1.5 h-4 w-4" aria-hidden="true" /> Refund
                            </Button>
                            <Button size="sm" disabled={pending || !canUse || invoices.length === 0} onClick={openApply}
                                title={canUse && invoices.length === 0 ? "The customer has no unpaid invoices in this currency" : undefined}>
                                <FileCheck2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Use on an invoice
                            </Button>
                        </div>
                    </RequireRole>
                    </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-muted-foreground">Credit note total</dt><dd className="text-base font-semibold tabular-nums">{money(note.total)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Used on invoices</dt><dd className="text-base font-semibold tabular-nums">{money(usedOnInvoices)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Refunded</dt><dd className="text-base font-semibold tabular-nums">{money(refunded)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Credit left</dt><dd className="text-base font-semibold tabular-nums text-primary">{money(note.status === "VOID" ? 0 : note.remainingBalance)}</dd></div>
                </dl>
            </div>

            {canUse && invoices.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                    <p><span className="font-semibold">What&apos;s next? </span>{note.contactName} has {invoices.length} unpaid invoice{invoices.length === 1 ? "" : "s"}. Use the credit on one, or refund it.</p>
                    <RequireRole min="MANAGER"><Button size="sm" disabled={pending} onClick={openApply}>Use on an invoice</Button></RequireRole>
                </div>
            ) : null}

            <section aria-labelledby="cn-lines" className="rounded-lg border bg-card">
                <h3 id="cn-lines" className="px-4 py-3 text-base font-semibold">Items</h3>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Item</TableHead>
                            <TableHead className="text-right">Qty</TableHead>
                            <TableHead className="text-right">Rate</TableHead>
                            <TableHead className="text-right">Tax</TableHead>
                            <TableHead className="text-right">Amount</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {note.items.map((i) => (
                            <TableRow key={i.id}>
                                <TableCell>
                                    <span className="font-medium">{i.description}</span>
                                    {i.restockInventory && i.warehouseName ? <span className="block text-xs text-muted-foreground">Returned to stock: {i.warehouseName}</span> : null}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">{i.quantity}</TableCell>
                                <TableCell className="text-right tabular-nums">{money(i.unitPrice)}</TableCell>
                                <TableCell className="text-right tabular-nums">{i.taxRate}% · {money(i.taxAmount)}</TableCell>
                                <TableCell className="text-right tabular-nums">{money(i.total)}</TableCell>
                            </TableRow>
                        ))}
                        <TableRow className="border-t-2 font-semibold">
                            <TableCell colSpan={3} className="text-right">Subtotal {money(note.subtotal)} · Tax {money(note.taxAmount)}</TableCell>
                            <TableCell className="text-right">Total</TableCell>
                            <TableCell className="text-right tabular-nums">{money(note.total)}</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            </section>

            <div className="grid gap-4 xl:grid-cols-2">
                <section aria-labelledby="cn-used" className="rounded-lg border bg-card">
                    <h3 id="cn-used" className="px-4 py-3 text-base font-semibold">Used on invoices</h3>
                    {note.applications.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">Not used yet.</p> : (
                        <Table>
                            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Invoice</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {note.applications.map((a) => (
                                    <TableRow key={a.id}>
                                        <TableCell>{formatDocDate(String(a.date))}</TableCell>
                                        <TableCell>{a.invoiceId ? <Link href={`/sales/invoices/${a.invoiceId}`} className="font-medium text-primary underline-offset-4 hover:underline">{a.invoiceNumber}</Link> : "—"}</TableCell>
                                        <TableCell className="text-right tabular-nums">{money(a.amount)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </section>
                <section aria-labelledby="cn-refunds" className="rounded-lg border bg-card">
                    <h3 id="cn-refunds" className="px-4 py-3 text-base font-semibold">Refunds</h3>
                    {note.refunds.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">No refunds.</p> : (
                        <Table>
                            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Method</TableHead><TableHead>Reference</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {note.refunds.map((r) => (
                                    <TableRow key={r.id}>
                                        <TableCell>{formatDocDate(String(r.refundDate))}</TableCell>
                                        <TableCell>{METHODS.find(([k]) => k === r.paymentMethod)?.[1] ?? r.paymentMethod}</TableCell>
                                        <TableCell>{r.reference || "—"}</TableCell>
                                        <TableCell className="text-right tabular-nums">{money(r.amount)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </section>
            </div>

            {note.notes || note.terms ? (
                <section aria-labelledby="cn-notes" className="space-y-2 rounded-lg border bg-card p-4 text-sm">
                    <h3 id="cn-notes" className="text-base font-semibold">Notes</h3>
                    {note.notes ? <p className="whitespace-pre-line">{note.notes}</p> : null}
                    {note.terms ? <p className="whitespace-pre-line text-muted-foreground">{note.terms}</p> : null}
                </section>
            ) : null}

            <Dialog open={dialog === "apply"} onOpenChange={(o) => !o && setDialog(null)}>
                <DialogContent>
                    <form onSubmit={submitApply} className="space-y-4">
                        <DialogHeader>
                            <DialogTitle>Use credit on an invoice</DialogTitle>
                            <DialogDescription>{money(note.remainingBalance)} of credit left. The invoice&apos;s balance goes down by the amount you use.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-2">
                            <Label htmlFor="cn-invoice">Invoice</Label>
                            <Select value={apply.invoiceId} onValueChange={(v) => {
                                const inv = invoices.find((i) => i.id === v)
                                setApply({ invoiceId: v, amount: inv ? String(Math.min(inv.balanceDue, note.remainingBalance)) : apply.amount })
                            }}>
                                <SelectTrigger id="cn-invoice"><SelectValue placeholder="Choose an unpaid invoice" /></SelectTrigger>
                                <SelectContent>
                                    {invoices.map((i) => <SelectItem key={i.id} value={i.id}>{i.invoiceNumber} · {money(i.balanceDue)} due</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="cn-apply-amount">Amount to use</Label>
                            <Input id="cn-apply-amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={note.remainingBalance} required value={apply.amount} onChange={(e) => setApply({ ...apply, amount: e.target.value })} />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
                            <Button type="submit" disabled={pending || !apply.invoiceId}>Use credit</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={dialog === "refund"} onOpenChange={(o) => !o && setDialog(null)}>
                <DialogContent>
                    <form onSubmit={submitRefund} className="space-y-4">
                        <DialogHeader>
                            <DialogTitle>Refund credit</DialogTitle>
                            <DialogDescription>Record money you paid back to {note.contactName}. Up to {money(note.remainingBalance)}.</DialogDescription>
                        </DialogHeader>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="cn-refund-amount">Amount</Label>
                                <Input id="cn-refund-amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={note.remainingBalance} required value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="cn-refund-date">Date</Label>
                                <Input id="cn-refund-date" type="date" required value={refund.date} onChange={(e) => setRefund({ ...refund, date: e.target.value })} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="cn-refund-method">Paid by</Label>
                                <Select value={refund.method} onValueChange={(v) => setRefund({ ...refund, method: v })}>
                                    <SelectTrigger id="cn-refund-method"><SelectValue /></SelectTrigger>
                                    <SelectContent>{METHODS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="cn-refund-ref">Reference</Label>
                                <Input id="cn-refund-ref" placeholder="Transaction or cheque number" value={refund.reference} onChange={(e) => setRefund({ ...refund, reference: e.target.value })} />
                            </div>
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
