"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Loader2, Plus, X } from "lucide-react"
import { toast } from "sonner"
import { createVendorCredit, type VendorCreditLookups } from "@/app/actions/finance/vendor-credits"
import type { TaxRegime } from "@/hooks/use-tax-regime"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { unwrap } from "@/lib/action-result"
import { roundMoney } from "@/lib/gst-engine"
import { formatCurrency } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Lookups = VendorCreditLookups
type Line = { key: number; description: string; quantity: string; unitPrice: string; taxRate: string }
let seq = 0

/** A credit note received from a supplier: vendor, the bill it's for (optional), lines; totals worked out again on the server */
export function NewVendorCreditForm({ lookups, regime, today }: { lookups: Lookups; regime: TaxRegime; today: string }) {
    const router = useRouter()
    const [contactId, setContactId] = useState(lookups.preset?.contactId ?? "")
    const [billId, setBillId] = useState(lookups.preset?.billId ?? "")
    const [creditDate, setCreditDate] = useState(today)
    const [vendorReference, setVendorReference] = useState("")
    const [notes, setNotes] = useState("")
    const [lines, setLines] = useState<Line[]>([{ key: ++seq, description: "", quantity: "1", unitPrice: "", taxRate: String(regime.defaultRate ?? 0) }])
    const [pending, start] = useTransition()
    const { trackProps, leave } = useUnsavedChanges({ contactId, billId, creditDate, vendorReference, notes, lines: lines.map(({ key: _k, ...l }) => l) })
    const bills = lookups.bills.filter((b) => b.contactId === contactId)
    const currency = bills.find((b) => b.id === billId)?.currency ?? lookups.base
    const money = (n: number) => formatCurrency(n, currency)
    const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
    const rows = lines.map((l) => {
        const net = roundMoney((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0))
        const tax = roundMoney((net * (Number(l.taxRate) || 0)) / 100)
        return { net, tax }
    })
    const total = roundMoney(rows.reduce((s, r) => s + r.net + r.tax, 0))

    const save = () => start(async () => {
        try {
            const { id } = unwrap(await createVendorCredit({ contactId, billId: billId || null, creditDate, vendorReference, notes, items: lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice), taxRate: Number(l.taxRate) })) }))
            toast.success("Vendor credit recorded")
            router.push(`/finance/vendor-credits/${id}`)
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The vendor credit couldn't be saved")
        }
    })

    return (
        <form {...trackProps} className="mx-auto max-w-4xl space-y-4" onSubmit={(e) => { e.preventDefault(); save() }}>
            <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="icon" aria-label="Back to vendor credits" onClick={() => leave("/finance/vendor-credits")}><ArrowLeft className="h-4 w-4" /></Button>
                <h1 className="text-xl font-semibold">New vendor credit</h1>
            </div>
            <section className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                    <Label htmlFor="vc-vendor">Vendor</Label>
                    <select id="vc-vendor" required className="h-9 rounded-md border bg-background px-2 text-sm" value={contactId} onChange={(e) => { setContactId(e.target.value); setBillId("") }}>
                        <option value="">Choose the vendor</option>
                        {lookups.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                </div>
                <div className="grid gap-1.5">
                    <Label htmlFor="vc-bill">For bill (optional)</Label>
                    <select id="vc-bill" className="h-9 rounded-md border bg-background px-2 text-sm" value={billId} disabled={!contactId} onChange={(e) => setBillId(e.target.value)}>
                        <option value="">No particular bill</option>
                        {bills.map((b) => <option key={b.id} value={b.id}>{b.number} · {b.date}</option>)}
                    </select>
                </div>
                <div className="grid gap-1.5">
                    <Label htmlFor="vc-date">Credit date</Label>
                    <Input id="vc-date" type="date" required value={creditDate} onChange={(e) => setCreditDate(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                    <Label htmlFor="vc-ref">Their credit note number (optional)</Label>
                    <Input id="vc-ref" maxLength={80} value={vendorReference} onChange={(e) => setVendorReference(e.target.value)} placeholder="As printed on the supplier's document" />
                </div>
            </section>
            <fieldset className="space-y-2 rounded-lg border bg-card p-4">
                <legend className="px-1 text-sm font-semibold">Items <span className="font-normal text-muted-foreground">({currency})</span></legend>
                {lines.map((l, i) => (
                    <div key={l.key} className="grid items-end gap-2 rounded-md border p-2 lg:grid-cols-[minmax(0,1fr)_6rem_8rem_6rem_auto]">
                        <div className="grid gap-1"><Label htmlFor={`d-${l.key}`} className="text-xs">Line {i + 1}</Label><Input id={`d-${l.key}`} required maxLength={500} value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} placeholder="What the credit is for" /></div>
                        <div className="grid gap-1"><Label htmlFor={`q-${l.key}`} className="text-xs">Qty</Label><Input id={`q-${l.key}`} type="number" min="0.01" step="0.01" required value={l.quantity} onChange={(e) => set(l.key, { quantity: e.target.value })} /></div>
                        <div className="grid gap-1"><Label htmlFor={`p-${l.key}`} className="text-xs">Rate</Label><Input id={`p-${l.key}`} type="number" min="0" step="0.01" required value={l.unitPrice} onChange={(e) => set(l.key, { unitPrice: e.target.value })} /></div>
                        <div className="grid gap-1"><Label htmlFor={`t-${l.key}`} className="text-xs">{regime.taxLabel} %</Label><Input id={`t-${l.key}`} type="number" min="0" max="100" step="0.01" value={l.taxRate} onChange={(e) => set(l.key, { taxRate: e.target.value })} /></div>
                        <Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Remove line ${i + 1}`}><X className="h-4 w-4" /></Button>
                    </div>
                ))}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button type="button" size="sm" variant="outline" onClick={() => setLines((ls) => [...ls, { key: ++seq, description: "", quantity: "1", unitPrice: "", taxRate: String(regime.defaultRate ?? 0) }])}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add line</Button>
                    <p className="text-sm">Total <span className="font-semibold tabular-nums">{money(total)}</span></p>
                </div>
            </fieldset>
            <section className="grid gap-1.5 rounded-lg border bg-card p-4">
                <Label htmlFor="vc-notes">Notes (optional)</Label>
                <textarea id="vc-notes" rows={3} maxLength={2000} className="w-full rounded-md border bg-background p-2 text-sm" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Enter notes for your records" />
            </section>
            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => leave("/finance/vendor-credits")}>Cancel</Button>
                <Button type="submit" disabled={pending || !contactId}>{pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Save vendor credit</Button>
            </div>
            <p className="text-xs text-muted-foreground">Saving puts it in the books: less owed to the vendor and less spent on purchases.</p>
        </form>
    )
}
