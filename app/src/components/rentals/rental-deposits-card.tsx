"use client"

import { useState, useTransition, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { Banknote, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { RequireRole } from "@/components/auth/role-context"
import { confirmAction } from "@/components/confirm-dialog"
import { unwrap } from "@/lib/action-result"
import { errorMessage, formatCurrency } from "@/lib/utils"
import { collectDeposit, deleteDeposit, keepDeposit, refundDeposit } from "@/app/actions/rental-deposits"
import type { DepositView } from "@/lib/rental-deposits"

export interface RentalDepositsData {
    deposits: DepositView[]
    openInvoices: { id: string; invoiceNumber: string; due: number }[]
    today: string
}

const METHODS: [string, string][] = [["BANK_TRANSFER", "Bank transfer"], ["UPI", "UPI"], ["CASH", "Cash"], ["CHEQUE", "Cheque"], ["CREDIT_CARD", "Credit card"], ["DEBIT_CARD", "Debit card"], ["OTHER", "Other"]]
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" })

type Mode = { kind: "collect" } | { kind: "keep" | "refund"; deposit: DepositView }

/** A rental invoice's security deposits (RENTAL_INVOICES_PLAN.md Step 6): collect, keep against an invoice, refund */
export function RentalDepositsCard({ invoiceId, currency, data }: { invoiceId: string; currency: string; data: RentalDepositsData }) {
    const router = useRouter()
    const [pending, startTransition] = useTransition()
    const [mode, setMode] = useState<Mode | null>(null)
    const [form, setForm] = useState({ amount: "", on: data.today, method: "BANK_TRANSFER", reference: "", invoiceId: "" })
    const money = (n: number) => formatCurrency(n, currency)
    const held = data.deposits.reduce((s, d) => s + d.held, 0)

    const open = (m: Mode) => {
        const amount = m.kind === "collect" ? "" : String(m.kind === "keep" ? Math.min(m.deposit.held, data.openInvoices[0]?.due ?? m.deposit.held) : m.deposit.held)
        setForm({ amount, on: data.today, method: "BANK_TRANSFER", reference: "", invoiceId: data.openInvoices[0]?.id ?? "" })
        setMode(m)
    }

    const submit = (e: FormEvent) => {
        e.preventDefault()
        if (!mode) return
        startTransition(async () => {
            try {
                if (mode.kind === "collect") unwrap(await collectDeposit({ invoiceId, amount: form.amount, receivedOn: form.on, paymentMethod: form.method, reference: form.reference }))
                else if (mode.kind === "keep") unwrap(await keepDeposit({ depositId: mode.deposit.id, invoiceId: form.invoiceId, amount: form.amount }))
                else unwrap(await refundDeposit({ depositId: mode.deposit.id, amount: form.amount, on: form.on, paymentMethod: form.method, reference: form.reference }))
                toast.success(mode.kind === "collect" ? "Deposit recorded" : mode.kind === "keep" ? "Deposit kept against the invoice" : "Refund recorded")
                setMode(null)
                router.refresh()
            } catch (err) {
                toast.error(errorMessage(err))
            }
        })
    }

    const remove = async (d: DepositView) => {
        const ok = await confirmAction({ title: `Delete the ${money(d.amount)} deposit?`, description: "Only for a deposit entered by mistake. It comes out of your books.", confirmLabel: "Delete deposit", destructive: true })
        if (!ok) return
        startTransition(async () => {
            try {
                unwrap(await deleteDeposit(d.id))
                toast.success("Deposit deleted")
                router.refresh()
            } catch (err) {
                toast.error(errorMessage(err))
            }
        })
    }

    const title = mode?.kind === "collect" ? "Collect deposit" : mode?.kind === "keep" ? "Keep deposit against an invoice" : "Refund deposit"

    return (
        <section aria-labelledby="rental-deposits-heading" className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="rental-deposits-heading" className="text-sm font-semibold">
                    Security deposit{data.deposits.length ? <span className="font-normal text-muted-foreground"> · {money(held)} held</span> : null}
                </h2>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => open({ kind: "collect" })}>
                    <Banknote className="mr-1.5 h-4 w-4" aria-hidden="true" /> Collect deposit
                </Button>
            </div>
            {data.deposits.length === 0 ? (
                <p className="text-sm text-muted-foreground">No deposit taken. A deposit is owed back to the customer, so it goes to Security deposits held, not to income.</p>
            ) : (
                <ul className="divide-y rounded-md border">
                    {data.deposits.map((d) => (
                        <li key={d.id} className="space-y-2 p-3 text-sm">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                    <div className="font-medium tabular-nums">{money(d.amount)} <span className="font-normal text-muted-foreground">received {day(d.receivedOn)}{d.reference ? ` · ${d.reference}` : ""}</span></div>
                                    <div className="text-muted-foreground tabular-nums">
                                        {d.settled ? "Settled" : `${money(d.held)} held`}{d.kept ? ` · ${money(d.kept)} kept` : ""}{d.refunded ? ` · ${money(d.refunded)} refunded` : ""}
                                    </div>
                                </div>
                                {d.held > 0 && (
                                    <RequireRole min="MANAGER">
                                        <div className="flex flex-wrap gap-2">
                                            <Button size="sm" variant="outline" disabled={pending || !data.openInvoices.length} onClick={() => open({ kind: "keep", deposit: d })} title={data.openInvoices.length ? undefined : "This customer has no unpaid invoice"}>Keep against invoice</Button>
                                            <Button size="sm" variant="outline" disabled={pending} onClick={() => open({ kind: "refund", deposit: d })}>Refund</Button>
                                            {!d.kept && !d.refunded && (
                                                <Button size="sm" variant="ghost" disabled={pending} onClick={() => remove(d)} aria-label={`Delete the ${money(d.amount)} deposit`}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
                                            )}
                                        </div>
                                    </RequireRole>
                                )}
                            </div>
                            {d.uses.length > 0 && (
                                <ul className="space-y-0.5 text-xs text-muted-foreground">
                                    {d.uses.map((u) => (
                                        <li key={u.id} className="tabular-nums">{day(u.on)}: {money(u.amount)} {u.kind === "kept" ? `kept against ${u.invoiceNumber ?? "an invoice"}` : "refunded"}</li>
                                    ))}
                                </ul>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            <Dialog open={!!mode} onOpenChange={(o) => !o && setMode(null)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>{title}</DialogTitle>
                        {mode && mode.kind !== "collect" && <DialogDescription>{money(mode.deposit.held)} of this deposit is held.</DialogDescription>}
                    </DialogHeader>
                    <form onSubmit={submit} className="space-y-4">
                        {mode?.kind === "keep" && (
                            <div className="grid gap-2">
                                <Label htmlFor="dep-invoice">Invoice</Label>
                                <Select value={form.invoiceId} onValueChange={(v) => setForm((f) => ({ ...f, invoiceId: v, amount: String(Math.min(mode.deposit.held, data.openInvoices.find((o) => o.id === v)?.due ?? mode.deposit.held)) }))}>
                                    <SelectTrigger id="dep-invoice"><SelectValue placeholder="Choose an unpaid invoice" /></SelectTrigger>
                                    <SelectContent>
                                        {data.openInvoices.map((o) => <SelectItem key={o.id} value={o.id}>{`${o.invoiceNumber} · ${money(o.due)} due`}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}
                        <div className="grid gap-2">
                            <Label htmlFor="dep-amount">Amount</Label>
                            <Input id="dep-amount" type="number" inputMode="decimal" min="0.01" step="0.01" required disabled={pending} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
                        </div>
                        {mode?.kind !== "keep" && (
                            <>
                                <div className="grid gap-2">
                                    <Label htmlFor="dep-date">{mode?.kind === "refund" ? "Refund date" : "Date received"}</Label>
                                    <Input id="dep-date" type="date" required max={data.today} disabled={pending} value={form.on} onChange={(e) => setForm((f) => ({ ...f, on: e.target.value }))} />
                                </div>
                                <div className="grid gap-2">
                                    <Label htmlFor="dep-method">{mode?.kind === "refund" ? "Paid back by" : "Paid by"}</Label>
                                    <Select value={form.method} onValueChange={(v) => setForm((f) => ({ ...f, method: v }))}>
                                        <SelectTrigger id="dep-method"><SelectValue /></SelectTrigger>
                                        <SelectContent>{METHODS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                                    </Select>
                                </div>
                                <div className="grid gap-2">
                                    <Label htmlFor="dep-ref">Reference (optional)</Label>
                                    <Input id="dep-ref" maxLength={200} disabled={pending} value={form.reference} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} />
                                </div>
                            </>
                        )}
                        {mode?.kind === "keep" && <p className="text-xs text-muted-foreground">It pays that invoice from the deposit, dated today. No money moves.</p>}
                        <DialogFooter>
                            <Button type="button" variant="outline" disabled={pending} onClick={() => setMode(null)}>Cancel</Button>
                            <Button type="submit" disabled={pending}>{pending ? "Saving…" : title}</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </section>
    )
}
