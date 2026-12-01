"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Loader2, Plus, X } from "lucide-react"
import { toast } from "sonner"
import type { RecurringFrequency } from "@prisma/client"
import { saveRecurringPurchase, type RecurringPurchaseLookups } from "@/app/actions/finance/recurring-purchases"
import { unwrap } from "@/lib/action-result"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export interface ScheduleFormValue {
    id: string
    kind: "BILL" | "EXPENSE"
    name: string
    frequency: RecurringFrequency
    firstRunDate: string
    endDate: string
    contactId: string
    lines: { description: string; quantity: number; unitPrice: number; taxPercent: number }[]
    dueDays: number
    title: string
    category: string
    accountId: string
    paymentAccountId: string
    amount: string
    taxAmount: string
    notes: string
    status: string
}

// Same wording as the server's FREQUENCIES (src/lib/recurring-purchases.ts, which can't be imported here)
const FREQUENCIES: [RecurringFrequency, string][] = [["WEEKLY", "Every week"], ["BIWEEKLY", "Every 2 weeks"], ["MONTHLY", "Every month"], ["QUARTERLY", "Every 3 months"], ["BIANNUALLY", "Every 6 months"], ["ANNUALLY", "Every year"]]
const CATEGORIES = ["Rent & Facilities", "Utilities", "Software & Hosting", "Professional Fees", "Office Supplies", "Marketing & Advertising", "Equipment & Maintenance", "Travel & Meals", "Insurance", "Other"]
type Line = { key: number; description: string; quantity: string; unitPrice: string; taxPercent: string }
let seq = 0

/** A recurring bill (vendor + lines) or expense (title, category, accounts, amount) */
export function ScheduleForm({ lookups, value }: { lookups: RecurringPurchaseLookups; value: ScheduleFormValue | null }) {
    const router = useRouter()
    const [kind, setKind] = useState<"BILL" | "EXPENSE">(value?.kind ?? "BILL")
    const [f, setF] = useState({
        name: value?.name ?? "", frequency: value?.frequency ?? ("MONTHLY" as RecurringFrequency), firstRunDate: value?.firstRunDate ?? lookups.today, endDate: value?.endDate ?? "",
        contactId: value?.contactId ?? "", dueDays: String(value?.dueDays ?? 0), title: value?.title ?? "", category: value?.category ?? "", accountId: value?.accountId ?? "",
        paymentAccountId: value?.paymentAccountId ?? "", amount: value?.amount ?? "", taxAmount: value?.taxAmount ?? "", notes: value?.notes ?? "",
    })
    const [lines, setLines] = useState<Line[]>(() => (value?.lines.length ? value.lines : [{ description: "", quantity: 1, unitPrice: 0, taxPercent: 0 }]).map((l) => ({ key: ++seq, description: l.description, quantity: String(l.quantity), unitPrice: l.unitPrice ? String(l.unitPrice) : "", taxPercent: String(l.taxPercent) })))
    const [pending, start] = useTransition()
    const { trackProps, leave } = useUnsavedChanges({ kind, f, lines: lines.map(({ key: _k, ...l }) => l) })
    const set = (patch: Partial<typeof f>) => setF((v) => ({ ...v, ...patch }))
    const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
    const stopped = value?.status === "STOPPED"

    const save = () => start(async () => {
        try {
            unwrap(await saveRecurringPurchase(value?.id ?? null, {
                kind, name: f.name, frequency: f.frequency, firstRunDate: f.firstRunDate, endDate: f.endDate || null, contactId: f.contactId || null,
                ...(kind === "BILL"
                    ? { lines: lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice), taxPercent: Number(l.taxPercent) })), dueDays: Number(f.dueDays) }
                    : { title: f.title, category: f.category, accountId: f.accountId, paymentAccountId: f.paymentAccountId || null, amount: Number(f.amount), taxAmount: Number(f.taxAmount || 0), notes: f.notes }),
            }))
            toast.success("Schedule saved")
            router.push("/finance/recurring")
            router.refresh()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The schedule couldn't be saved")
        }
    })

    const select = (id: string, label: string, val: string, on: (v: string) => void, options: { id: string; name: string }[], empty: string, required = false) => (
        <div className="grid gap-1.5">
            <Label htmlFor={id}>{label}</Label>
            <select id={id} required={required} className="h-9 rounded-md border bg-background px-2 text-sm" value={val} onChange={(e) => on(e.target.value)}>
                <option value="">{empty}</option>
                {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
        </div>
    )

    return (
        <form {...trackProps} className="mx-auto max-w-4xl space-y-4" onSubmit={(e) => { e.preventDefault(); save() }}>
            <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="icon" aria-label="Back to recurring bills and expenses" onClick={() => leave("/finance/recurring")}><ArrowLeft className="h-4 w-4" /></Button>
                <h1 className="text-xl font-semibold">{value ? value.name : "New recurring bill or expense"}</h1>
            </div>
            {stopped && <p className="rounded-lg border bg-muted/40 p-3 text-sm">This schedule has stopped and can&apos;t be changed. Set up a new one.</p>}
            <section className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
                <fieldset className="sm:col-span-2" disabled={!!value}>
                    <legend className="mb-1.5 text-sm font-medium">Make a draft</legend>
                    <div className="flex gap-4 text-sm">
                        <label className="flex items-center gap-1.5"><input type="radio" name="kind" checked={kind === "BILL"} onChange={() => setKind("BILL")} className="accent-[var(--primary)]" /> Bill (from a vendor)</label>
                        <label className="flex items-center gap-1.5"><input type="radio" name="kind" checked={kind === "EXPENSE"} onChange={() => setKind("EXPENSE")} className="accent-[var(--primary)]" /> Expense</label>
                    </div>
                </fieldset>
                <div className="grid gap-1.5"><Label htmlFor="rp-name">Name</Label><Input id="rp-name" required maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Enter a name for the schedule" /></div>
                <div className="grid gap-1.5">
                    <Label htmlFor="rp-freq">Repeats</Label>
                    <select id="rp-freq" className="h-9 rounded-md border bg-background px-2 text-sm" value={f.frequency} onChange={(e) => set({ frequency: e.target.value as RecurringFrequency })}>
                        {FREQUENCIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                </div>
                <div className="grid gap-1.5"><Label htmlFor="rp-first">{value ? "Next draft on" : "First draft on"}</Label><Input id="rp-first" type="date" required min={value ? undefined : lookups.today} value={f.firstRunDate} onChange={(e) => set({ firstRunDate: e.target.value })} /></div>
                <div className="grid gap-1.5"><Label htmlFor="rp-end">Last draft by (optional)</Label><Input id="rp-end" type="date" min={f.firstRunDate} value={f.endDate} onChange={(e) => set({ endDate: e.target.value })} /></div>
                {select("rp-vendor", kind === "BILL" ? "Vendor" : "Vendor (optional)", f.contactId, (v) => set({ contactId: v }), lookups.vendors, kind === "BILL" ? "Choose the vendor" : "No vendor", kind === "BILL")}
                {kind === "BILL" && <div className="grid gap-1.5"><Label htmlFor="rp-due">Due how many days after the bill date</Label><Input id="rp-due" type="number" min={0} max={365} step={1} value={f.dueDays} onChange={(e) => set({ dueDays: e.target.value })} /></div>}
            </section>

            {kind === "BILL" ? (
                <fieldset className="space-y-2 rounded-lg border bg-card p-4">
                    <legend className="px-1 text-sm font-semibold">Lines <span className="font-normal text-muted-foreground">({lookups.currency}; change them on each draft if the amount varies)</span></legend>
                    {lines.map((l, i) => (
                        <div key={l.key} className="grid items-end gap-2 rounded-md border p-2 lg:grid-cols-[minmax(0,1fr)_6rem_8rem_6rem_auto]">
                            <div className="grid gap-1"><Label htmlFor={`rd-${l.key}`} className="text-xs">Line {i + 1}</Label><Input id={`rd-${l.key}`} required maxLength={500} value={l.description} onChange={(e) => setLine(l.key, { description: e.target.value })} placeholder="What the bill is for" /></div>
                            <div className="grid gap-1"><Label htmlFor={`rq-${l.key}`} className="text-xs">Qty</Label><Input id={`rq-${l.key}`} type="number" min="0.01" step="0.01" required value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} /></div>
                            <div className="grid gap-1"><Label htmlFor={`rr-${l.key}`} className="text-xs">Rate</Label><Input id={`rr-${l.key}`} type="number" min="0" step="0.01" required value={l.unitPrice} onChange={(e) => setLine(l.key, { unitPrice: e.target.value })} /></div>
                            <div className="grid gap-1"><Label htmlFor={`rt-${l.key}`} className="text-xs">Tax %</Label><Input id={`rt-${l.key}`} type="number" min="0" max="100" step="0.01" value={l.taxPercent} onChange={(e) => setLine(l.key, { taxPercent: e.target.value })} /></div>
                            <Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Remove line ${i + 1}`}><X className="h-4 w-4" /></Button>
                        </div>
                    ))}
                    <Button type="button" size="sm" variant="outline" onClick={() => setLines((ls) => [...ls, { key: ++seq, description: "", quantity: "1", unitPrice: "", taxPercent: "0" }])}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add line</Button>
                </fieldset>
            ) : (
                <section className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
                    <div className="grid gap-1.5"><Label htmlFor="rp-title">Expense title</Label><Input id="rp-title" required maxLength={200} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="Shown on each draft" /></div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="rp-cat">Category</Label>
                        <select id="rp-cat" required className="h-9 rounded-md border bg-background px-2 text-sm" value={f.category} onChange={(e) => set({ category: e.target.value })}>
                            <option value="">Choose a category</option>
                            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </div>
                    {select("rp-acct", "Expense account", f.accountId, (v) => set({ accountId: v }), lookups.expenseAccounts, "Choose the account", true)}
                    {select("rp-pay", "Paid from (optional)", f.paymentAccountId, (v) => set({ paymentAccountId: v }), lookups.paymentAccounts, "Choose when paying")}
                    <div className="grid gap-1.5"><Label htmlFor="rp-amount">Amount before tax ({lookups.currency})</Label><Input id="rp-amount" type="number" min="0.01" step="0.01" required value={f.amount} onChange={(e) => set({ amount: e.target.value })} /></div>
                    <div className="grid gap-1.5"><Label htmlFor="rp-tax">Tax amount</Label><Input id="rp-tax" type="number" min="0" step="0.01" value={f.taxAmount} onChange={(e) => set({ taxAmount: e.target.value })} /></div>
                    <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="rp-notes">Notes (optional)</Label><textarea id="rp-notes" rows={2} maxLength={1000} className="w-full rounded-md border bg-background p-2 text-sm" value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Copied onto each draft" /></div>
                </section>
            )}

            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => leave("/finance/recurring")}>Cancel</Button>
                <Button type="submit" disabled={pending || stopped}>{pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Save schedule</Button>
            </div>
        </form>
    )
}
