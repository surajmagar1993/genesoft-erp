"use client"

import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import type { CreditNoteReason } from "@prisma/client"
import { createCreditNote, type CreditNoteFormLookups } from "@/app/actions/sales/credit-notes"
import type { TaxRegime } from "@/hooks/use-tax-regime"
import { localeForCurrency } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { unwrap } from "@/lib/action-result"
import { roundMoney } from "@/lib/gst-engine"
import { CREDIT_NOTE_REASON } from "../credit-note-status"

type Line = { key: number; productId: string; description: string; code: string; quantity: string; unitPrice: string; taxRate: string; restock: boolean; warehouseId: string }
const NONE = "none"

/** Issue a credit note: customer, the invoice it corrects (optional), reason and items */
export function NewCreditNoteForm({ lookups, regime, initialContactId, initialInvoiceId }: { lookups: CreditNoteFormLookups; regime: TaxRegime; initialContactId: string; initialInvoiceId: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    // The business's tax setup, from the server (so new lines start at its default rate)
    const { taxLabel, standardRates: rates, defaultRate, currency } = regime
    // The note is saved in the chosen invoice's currency, else the business's
    const noteCurrency = (invoiceIdRef: string) => lookups.invoices.find((i) => i.id === invoiceIdRef)?.currencyCode || currency
    const codeLabel = regime.mode === "IN_GST" ? "HSN/SAC" : "Item code"
    const blank = (key: number): Line => ({ key, productId: "", description: "", code: "", quantity: "1", unitPrice: "", taxRate: String(defaultRate), restock: false, warehouseId: lookups.warehouses[0]?.id ?? "" })

    const [contactId, setContactId] = useState(initialContactId)
    const [invoiceId, setInvoiceId] = useState(initialInvoiceId)
    const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10))
    const [reason, setReason] = useState<CreditNoteReason>("GOODS_RETURN")
    const [notes, setNotes] = useState("")
    const [terms, setTerms] = useState("")
    const [lines, setLines] = useState<Line[]>([blank(1)])

    const shownCurrency = noteCurrency(invoiceId)
    const formatMoney = (n: number) => new Intl.NumberFormat(shownCurrency === currency ? regime.locale || localeForCurrency(currency) : localeForCurrency(shownCurrency), { style: "currency", currency: shownCurrency }).format(n)
    const invoices = useMemo(() => lookups.invoices.filter((i) => i.contactId === contactId), [lookups.invoices, contactId])
    // Shown only; the server works the amounts out again
    const totals = lines.reduce((t, l) => {
        const sub = roundMoney(Number(l.quantity || 0) * Number(l.unitPrice || 0))
        const tax = roundMoney(sub * Number(l.taxRate || 0) / 100)
        return { sub: t.sub + sub, tax: t.tax + tax }
    }, { sub: 0, tax: 0 })
    const total = roundMoney(totals.sub + totals.tax)

    const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
    const pickProduct = (key: number, productId: string) => {
        const p = lookups.products.find((x) => x.id === productId)
        setLine(key, p ? { productId, description: p.name, unitPrice: String(p.unitPrice), code: p.hsnSacCode ?? "" } : { productId: "", restock: false })
    }

    const save = (e: React.FormEvent) => {
        e.preventDefault()
        if (!contactId) return toast.error("Choose the customer.")
        if (lines.some((l) => !l.description.trim())) return toast.error("Describe each item.")
        if (total <= 0) return toast.error("The credit note's total must be more than zero.")
        start(async () => {
            try {
                const { id } = unwrap(await createCreditNote({
                    contactId,
                    invoiceId: invoiceId || undefined,
                    issueDate,
                    reason,
                    notes: notes.trim() || undefined,
                    terms: terms.trim() || undefined,
                    items: lines.map((l) => ({
                        productId: l.productId || undefined,
                        description: l.description.trim(),
                        hsnSacCode: l.code.trim() || undefined,
                        quantity: Number(l.quantity),
                        unitPrice: Number(l.unitPrice),
                        taxRate: Number(l.taxRate),
                        restockInventory: Boolean(l.productId) && l.restock,
                        warehouseId: l.productId && l.restock ? l.warehouseId || undefined : undefined,
                    })),
                }))
                toast.success("Credit note issued")
                router.push(`/sales/credit-notes/${id}`)
            } catch (error) {
                toast.error(error instanceof Error ? error.message : "The credit note couldn't be saved")
            }
        })
    }

    // Back/Cancel are links, so the guard catches them too
    const { trackProps } = useUnsavedChanges({ contactId, invoiceId, issueDate, reason, notes, terms, lines })

    return (
        <form onSubmit={save} className="mx-auto max-w-5xl space-y-6 pb-12" {...trackProps}>
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to credit notes"><Link href="/sales/credit-notes"><ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link></Button>
                <h1 className="text-xl font-semibold">New credit note</h1>
            </div>

            <section aria-labelledby="cn-who" className="space-y-4 rounded-lg border bg-card p-4">
                <h2 id="cn-who" className="text-base font-semibold">1. Customer and reason</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                        <Label htmlFor="cn-customer">Customer *</Label>
                        <Select value={contactId} onValueChange={(v) => { setContactId(v); setInvoiceId("") }}>
                            <SelectTrigger id="cn-customer" className="w-full"><SelectValue placeholder="Choose the customer" /></SelectTrigger>
                            <SelectContent>{lookups.customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="cn-invoice">Invoice it corrects</Label>
                        <Select value={invoiceId || NONE} onValueChange={(v) => setInvoiceId(v === NONE ? "" : v)} disabled={!contactId}>
                            <SelectTrigger id="cn-invoice" className="w-full"><SelectValue placeholder="Optional" /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={NONE}>No particular invoice</SelectItem>
                                {invoices.map((i) => <SelectItem key={i.id} value={i.id}>{i.invoiceNumber}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="cn-date">Date</Label>
                        <Input id="cn-date" type="date" required value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="cn-reason">Reason *</Label>
                        <Select value={reason} onValueChange={(v) => setReason(v as CreditNoteReason)}>
                            <SelectTrigger id="cn-reason" className="w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>{Object.entries(CREDIT_NOTE_REASON).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                </div>
            </section>

            <section aria-labelledby="cn-items" className="space-y-4 rounded-lg border bg-card p-4">
                <h2 id="cn-items" className="text-base font-semibold">2. Items</h2>
                {lines.map((l, n) => (
                    <fieldset key={l.key} className="space-y-3 rounded-md border p-3">
                        <legend className="px-1 text-sm font-medium">Item {n + 1}</legend>
                        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_8rem]">
                            <div className="space-y-1">
                                <Label htmlFor={`cn-p-${l.key}`} className="text-xs">Product</Label>
                                <Select value={l.productId || NONE} onValueChange={(v) => pickProduct(l.key, v === NONE ? "" : v)}>
                                    <SelectTrigger id={`cn-p-${l.key}`} className="w-full"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={NONE}>Not from the catalog</SelectItem>
                                        {lookups.products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ""}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor={`cn-d-${l.key}`} className="text-xs">Description *</Label>
                                <Input id={`cn-d-${l.key}`} required placeholder="What the credit is for" value={l.description} onChange={(e) => setLine(l.key, { description: e.target.value })} />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor={`cn-c-${l.key}`} className="text-xs">{codeLabel}</Label>
                                <Input id={`cn-c-${l.key}`} value={l.code} onChange={(e) => setLine(l.key, { code: e.target.value })} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[6rem_9rem_9rem_minmax(0,1fr)_auto] sm:items-end">
                            <div className="space-y-1">
                                <Label htmlFor={`cn-q-${l.key}`} className="text-xs">Quantity</Label>
                                <Input id={`cn-q-${l.key}`} type="number" inputMode="decimal" min="0.01" step="any" required value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor={`cn-r-${l.key}`} className="text-xs">Rate</Label>
                                <Input id={`cn-r-${l.key}`} type="number" inputMode="decimal" min="0" step="0.01" required value={l.unitPrice} onChange={(e) => setLine(l.key, { unitPrice: e.target.value })} />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor={`cn-t-${l.key}`} className="text-xs">{taxLabel} %</Label>
                                <Select value={l.taxRate} onValueChange={(v) => setLine(l.key, { taxRate: v })}>
                                    <SelectTrigger id={`cn-t-${l.key}`} className="w-full"><SelectValue /></SelectTrigger>
                                    <SelectContent>{[...new Set([...rates, Number(l.taxRate)])].map((r) => <SelectItem key={r} value={String(r)}>{r}%</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <div className="col-span-2 sm:col-span-1">
                                {l.productId && lookups.warehouses.length ? (
                                    <div className="flex flex-wrap items-center gap-2 text-sm">
                                        <label className="flex items-center gap-2">
                                            <input type="checkbox" className="h-4 w-4" checked={l.restock} onChange={(e) => setLine(l.key, { restock: e.target.checked })} />
                                            Put back in stock
                                        </label>
                                        {l.restock ? (
                                            <Select value={l.warehouseId} onValueChange={(v) => setLine(l.key, { warehouseId: v })}>
                                                <SelectTrigger className="h-9 w-48" aria-label={`Warehouse for item ${n + 1}`}><SelectValue /></SelectTrigger>
                                                <SelectContent>{lookups.warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                                            </Select>
                                        ) : null}
                                    </div>
                                ) : null}
                            </div>
                            <Button type="button" variant="ghost" size="icon" aria-label={`Remove item ${n + 1}`} disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                        </div>
                    </fieldset>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, blank(Math.max(...ls.map((x) => x.key)) + 1)])}>
                    <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add item
                </Button>
                <dl className="ml-auto grid max-w-xs grid-cols-2 gap-1 text-sm">
                    <dt className="text-muted-foreground">Subtotal</dt><dd className="text-right tabular-nums">{formatMoney(roundMoney(totals.sub))}</dd>
                    <dt className="text-muted-foreground">{taxLabel}</dt><dd className="text-right tabular-nums">{formatMoney(roundMoney(totals.tax))}</dd>
                    <dt className="font-semibold">Total credit</dt><dd className="text-right font-semibold tabular-nums">{formatMoney(total)}</dd>
                </dl>
            </section>

            <section aria-labelledby="cn-notes" className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2">
                <h2 id="cn-notes" className="text-base font-semibold sm:col-span-2">3. Notes</h2>
                <div className="space-y-2">
                    <Label htmlFor="cn-note">Notes for the customer</Label>
                    <Textarea id="cn-note" rows={3} placeholder="Why the customer is credited" value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="cn-terms">Terms</Label>
                    <Textarea id="cn-terms" rows={3} placeholder="How the credit can be used" value={terms} onChange={(e) => setTerms(e.target.value)} />
                </div>
            </section>

            <div className="flex justify-end gap-2">
                <Button asChild variant="outline"><Link href="/sales/credit-notes">Cancel</Link></Button>
                <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Issue credit note"}</Button>
            </div>
        </form>
    )
}
