"use client"

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Plus, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { createRentalInvoice, previewRentalInvoiceUnits } from "@/app/actions/rental-invoices"
import { sendInvoiceEmail } from "@/app/actions/sales/invoices"
import { unwrap } from "@/lib/action-result"
import { roundMoney } from "@/lib/gst-engine"
import { PAYMENT_TERMS, dueDateFor, parsePaymentTerms, paymentTermsName, type PaymentTerms } from "@/lib/payment-terms"
import { compressSerials, isDay, periodDays, rentalPeriodEnd, type RentalPeriodKind } from "@/lib/rental-period"
import type { RentalOption } from "@/lib/rental-invoices"

type Customer = { id: string; name: string; email: string | null; paymentTerms: string | null }
type Regime = { mode: "IN_GST" | "SINGLE"; taxLabel: string; standardRates: number[]; defaultRate: number; currency: string; locale: string; defaultNotes: string; defaultTerms: string; defaultPaymentTerms: PaymentTerms | null }
type Line = { key: string; option: string; description: string; quantity: string; rate: string; taxRate: string; serials: string[] }
type Preview = { name: string; wanted: number; units: { serialNumber: string | null; assetCode: string | null; out: boolean }[] }

const PERIODS: { kind: RentalPeriodKind; label: string; per: string }[] = [
    { kind: "MONTH", label: "Month", per: "per month" },
    { kind: "WEEK", label: "Week", per: "per week" },
    { kind: "CUSTOM", label: "Custom dates", per: "per day" },
]

let lineSeq = 0
const newLine = (taxRate: number): Line => ({ key: `l${++lineSeq}`, option: "", description: "", quantity: "1", rate: "", taxRate: String(taxRate), serials: [] })
const printDay = (v: string) => new Date(`${v}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })

export function RentalInvoiceForm({ customers, presetCustomerId, options, nextNumber, today, regime }: {
    customers: Customer[]
    presetCustomerId?: string
    options: RentalOption[]
    nextNumber: string
    today: string
    regime: Regime
}) {
    const router = useRouter()
    const preset = customers.find((c) => c.id === presetCustomerId)
    const [form, setForm] = useState(() => {
        const invoiceDate = today // the business's calendar day, the same on the server and in the browser
        const paymentTerms = parsePaymentTerms(preset?.paymentTerms) ?? regime.defaultPaymentTerms ?? "DUE_ON_RECEIPT"
        return {
            contactId: preset?.id ?? "",
            invoiceDate,
            paymentTerms: paymentTerms as PaymentTerms,
            dueDate: dueDateFor(paymentTerms, invoiceDate) ?? invoiceDate,
            period: "MONTH" as RentalPeriodKind,
            from: invoiceDate,
            to: "",
            lines: [newLine(regime.defaultRate)],
            notes: regime.defaultNotes,
            terms: regime.defaultTerms,
        }
    })
    const [saving, setSaving] = useState(false)
    const { leave, trackProps } = useUnsavedChanges(form)
    const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }))
    const setLine = (key: string, patch: Partial<Line>) => setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }))

    const customer = customers.find((c) => c.id === form.contactId)
    const optionOf = useMemo(() => new Map(options.map((o) => [o.key, o])), [options])
    const per = PERIODS.find((p) => p.kind === form.period)!.per

    // The period's end and length (custom: as typed)
    let periodEnd: string | null = null
    let periodProblem: string | null = null
    try {
        periodEnd = isDay(form.from) ? rentalPeriodEnd(form.period, form.from, form.period === "CUSTOM" ? form.to : undefined) : null
    } catch (e) {
        periodProblem = e instanceof Error ? e.message : String(e)
    }
    const days = periodEnd ? periodDays(form.from, periodEnd) : 0

    // Money as the server works it out, line by line (the server recounts on save)
    const money = (n: number) => new Intl.NumberFormat(regime.locale, { style: "currency", currency: regime.currency }).format(n)
    const round = roundMoney
    const amounts = form.lines.map((l) => {
        const unit = round((Number(l.rate) || 0) * (form.period === "CUSTOM" ? days : 1))
        const net = round(unit * (Number(l.quantity) || 0))
        return { net, tax: round((net * (Number(l.taxRate) || 0)) / 100) }
    })
    const subtotal = round(amounts.reduce((s, a) => s + a.net, 0))
    const tax = round(amounts.reduce((s, a) => s + a.tax, 0))
    const units = form.lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0)

    // Which units each line will get: asked of the server when the lines change (nothing is saved)
    const linesForServer = form.lines
        .filter((l) => optionOf.has(l.option) && Number(l.quantity) >= 1)
        .map((l) => ({ key: l.key, model: optionOf.get(l.option)!.model, quantity: Math.floor(Number(l.quantity)), rate: Number(l.rate) || 0, serials: l.serials }))
    const previewKey = JSON.stringify(linesForServer.map(({ key, model, quantity, serials }) => ({ key, model, quantity, serials })))
    const [preview, setPreview] = useState<{ key: string; lines: Map<string, Preview>; error: string | null }>({ key: "", lines: new Map(), error: null })
    const asked = useRef(0)
    useEffect(() => {
        const ask = ++asked.current // also drops an answer still on its way when no line is left to check
        if (!linesForServer.length) return
        const timer = setTimeout(() => {
            previewRentalInvoiceUnits(linesForServer.map(({ key: _key, ...l }) => l))
                .then((r) => {
                    if (ask !== asked.current) return // an older answer
                    if (r.success) setPreview({ key: previewKey, lines: new Map(r.data.map((p, i) => [linesForServer[i].key, p])), error: null })
                    else setPreview({ key: previewKey, lines: new Map(), error: r.error })
                })
                .catch(() => ask === asked.current && setPreview({ key: previewKey, lines: new Map(), error: "The units couldn't be checked. They are checked again when you save." }))
        }, 400)
        return () => clearTimeout(timer)
        // linesForServer is rebuilt each render; previewKey says when it really changed
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [previewKey])
    const current = preview.key === previewKey || !linesForServer.length

    const save = async (mode: "draft" | "issue" | "send") => {
        if (saving) return
        const problem =
            (!form.contactId && "Choose a customer") ||
            (!isDay(form.invoiceDate) && "Choose the invoice date") ||
            (form.paymentTerms === "CUSTOM" && !isDay(form.dueDate) && "Choose the due date") ||
            periodProblem ||
            (!periodEnd && "Choose the rental start date") ||
            (form.lines.some((l) => !l.option) && "Choose what to rent on each line, or remove the line") ||
            (form.lines.some((l) => !(Number(l.quantity) >= 1) || !Number.isInteger(Number(l.quantity))) && "Each line needs a whole number of units, 1 or more") ||
            (form.lines.some((l) => l.rate.trim() === "" || !(Number(l.rate) >= 0)) && "Enter a rate on each line")
        if (problem) {
            toast.error(problem)
            return
        }
        setSaving(true)
        try {
            const saved = unwrap(await createRentalInvoice({
                contactId: form.contactId,
                invoiceDate: form.invoiceDate,
                paymentTerms: form.paymentTerms,
                dueDate: form.dueDate,
                period: { kind: form.period, from: form.from, to: form.period === "CUSTOM" ? form.to : undefined },
                lines: form.lines.map((l) => ({ model: optionOf.get(l.option)!.model, description: l.description, quantity: Number(l.quantity), rate: Number(l.rate), taxRate: Number(l.taxRate), serials: l.serials })),
                notes: form.notes,
                terms: form.terms,
                issue: mode === "issue",
            }))
            if (mode === "send") {
                // Sending issues the draft (its units go out) and emails it
                const sent = await sendInvoiceEmail(saved.id).catch(() => ({ error: "The email couldn't be sent. Open the invoice to check whether it was issued, then use Send." }))
                if (sent.error) toast.error(`${saved.invoiceNumber} saved. ${sent.error}`)
                else toast.success(`${saved.invoiceNumber} saved and sent`)
            } else {
                toast.success(mode === "issue" ? `${saved.invoiceNumber} issued` : `${saved.invoiceNumber} saved as a draft`)
            }
            router.push(`/sales/invoices/${saved.id}`)
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "The rental invoice couldn't be saved.")
            setSaving(false)
        }
    }

    const sendHint = customer && !customer.email ? "Add the customer's email to send" : undefined
    const actions = (compact: boolean) => (
        <>
            <Button type="button" onClick={() => save("issue")} disabled={saving}>{saving ? "Saving…" : compact ? "Issue" : "Save and issue"}</Button>
            <Button type="button" variant="secondary" onClick={() => save("send")} disabled={saving || !!sendHint} title={sendHint}>{compact ? "Send" : "Save and send"}</Button>
            <Button type="button" variant="outline" onClick={() => save("draft")} disabled={saving}>{compact ? "Draft" : "Save as draft"}</Button>
        </>
    )

    return (
        <div className="flex-1 space-y-6 p-4 sm:p-8 pt-6" {...trackProps}>
            <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="ghost" size="icon" onClick={() => leave("/sales/rental")} aria-label="Back to rentals">
                    <ArrowLeft className="h-5 w-5" />
                </Button>
                <div>
                    <h1 className="text-xl font-semibold">New rental invoice</h1>
                    <p className="text-sm text-muted-foreground">Billed in advance for the period. Units go out when it is issued.</p>
                </div>
            </div>

            <form aria-labelledby="rental-form-title" onSubmit={(e) => { e.preventDefault(); save("issue") }} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] items-start">
                <h2 id="rental-form-title" className="sr-only">Rental invoice details</h2>
                <div className="space-y-6 min-w-0">
                    <section aria-labelledby="sec-customer" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
                        <h3 id="sec-customer" className="text-base font-semibold">1. Customer and dates</h3>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2 sm:col-span-2">
                                <Label htmlFor="contactId">Customer <span aria-hidden="true">*</span></Label>
                                <Select
                                    value={form.contactId}
                                    onValueChange={(v) => {
                                        const terms = parsePaymentTerms(customers.find((c) => c.id === v)?.paymentTerms)
                                        setForm((f) => ({ ...f, contactId: v, ...(terms ? { paymentTerms: terms, dueDate: dueDateFor(terms, f.invoiceDate) ?? f.dueDate } : {}) }))
                                    }}
                                >
                                    <SelectTrigger id="contactId" aria-required="true" className="w-full"><SelectValue placeholder="Choose a customer" /></SelectTrigger>
                                    <SelectContent>
                                        {customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}{c.email ? ` (${c.email})` : ""}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                {!customers.length && <p className="text-xs text-muted-foreground">No customers yet. Add one in Customers first.</p>}
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="invoiceDate">Invoice date</Label>
                                <Input id="invoiceDate" name="invoiceDate" type="date" required value={form.invoiceDate}
                                    onChange={(e) => { const d = e.target.value; setForm((f) => ({ ...f, invoiceDate: d, dueDate: dueDateFor(f.paymentTerms, d) ?? f.dueDate })) }} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="paymentTerms">Payment terms</Label>
                                <Select value={form.paymentTerms} onValueChange={(v) => setForm((f) => ({ ...f, paymentTerms: v as PaymentTerms, dueDate: dueDateFor(v as PaymentTerms, f.invoiceDate) ?? f.dueDate }))}>
                                    <SelectTrigger id="paymentTerms" className="w-full"><SelectValue>{paymentTermsName(form.paymentTerms)}</SelectValue></SelectTrigger>
                                    <SelectContent>{PAYMENT_TERMS.map((t) => <SelectItem key={t.code} value={t.code}>{t.label}</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="dueDate">Due date</Label>
                                <Input id="dueDate" name="dueDate" type="date" value={form.dueDate} min={form.invoiceDate}
                                    readOnly={form.paymentTerms !== "CUSTOM"} aria-describedby="dueDate-help"
                                    onChange={(e) => set("dueDate", e.target.value)} />
                                <p id="dueDate-help" className="text-xs text-muted-foreground">{form.paymentTerms === "CUSTOM" ? "Choose the date." : "From the payment terms."}</p>
                            </div>
                        </div>
                    </section>

                    <section aria-labelledby="sec-period" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
                        <h3 id="sec-period" className="text-base font-semibold">2. Rental period</h3>
                        <fieldset className="space-y-2">
                            <legend className="text-sm font-medium">Bill for</legend>
                            <div className="flex flex-wrap gap-2">
                                {PERIODS.map((p) => (
                                    <label key={p.kind} className="flex items-center gap-2 rounded-md border px-3 h-9 text-sm cursor-pointer has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                                        <input type="radio" name="period" value={p.kind} checked={form.period === p.kind} onChange={() => set("period", p.kind)} className="accent-[var(--primary)]" />
                                        {p.label}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="from">Starts on</Label>
                                <Input id="from" name="from" type="date" required value={form.from} onChange={(e) => set("from", e.target.value)} />
                            </div>
                            {form.period === "CUSTOM" ? (
                                <div className="space-y-2">
                                    <Label htmlFor="to">Ends on</Label>
                                    <Input id="to" name="to" type="date" required min={form.from} value={form.to} onChange={(e) => set("to", e.target.value)}
                                        aria-invalid={periodProblem && form.to ? true : undefined} aria-describedby="period-help" />
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <p className="text-sm font-medium">Ends on</p>
                                    <p className="h-9 flex items-center text-sm">{periodEnd ? printDay(periodEnd) : "—"}</p>
                                </div>
                            )}
                        </div>
                        <p id="period-help" className="text-xs text-muted-foreground" aria-live="polite">
                            {periodEnd ? `${days} day${days === 1 ? "" : "s"}, billed in advance. The next period is billed from the invoice.` : form.period === "CUSTOM" && form.to ? periodProblem : "Choose the dates."}
                        </p>
                    </section>

                    <section aria-labelledby="sec-items" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
                        <h3 id="sec-items" className="text-base font-semibold">3. Items</h3>
                        {!options.length && (
                            <p className="text-sm text-muted-foreground">Nothing to rent yet. Add rental units in Rentals, or stock items in Items.</p>
                        )}
                        <ol className="space-y-4">
                            {form.lines.map((l, i) => (
                                <RentalLine
                                    key={l.key}
                                    index={i}
                                    line={l}
                                    options={options}
                                    per={per}
                                    regime={regime}
                                    amount={money(amounts[i].net)}
                                    preview={current ? preview.lines.get(l.key) : undefined}
                                    checking={!current && optionOf.has(l.option)}
                                    onChange={(patch) => setLine(l.key, patch)}
                                    onRemove={form.lines.length > 1 ? () => set("lines", form.lines.filter((x) => x.key !== l.key)) : undefined}
                                />
                            ))}
                        </ol>
                        {current && preview.error && <p role="alert" className="text-sm text-destructive">{preview.error}</p>}
                        <Button type="button" variant="outline" size="sm" onClick={() => set("lines", [...form.lines, newLine(regime.defaultRate)])}>
                            <Plus className="h-4 w-4" aria-hidden="true" /> Add item
                        </Button>
                    </section>

                    <section aria-labelledby="sec-notes" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
                        <h3 id="sec-notes" className="text-base font-semibold">4. Notes and terms</h3>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="notes">Notes</Label>
                                <Textarea id="notes" name="notes" rows={4} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="terms">Terms and conditions</Label>
                                <Textarea id="terms" name="terms" rows={4} value={form.terms} onChange={(e) => set("terms", e.target.value)} />
                            </div>
                        </div>
                    </section>
                </div>

                <aside aria-label="Rental invoice total" className="rounded-lg border bg-card p-4 sm:p-5 space-y-4 lg:sticky lg:top-4">
                    <h3 className="text-base font-semibold">Summary</h3>
                    <dl className="space-y-2 text-sm tabular-nums">
                        <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Number</dt><dd className="font-mono">{nextNumber}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Period</dt><dd className="text-right">{periodEnd ? `${printDay(form.from)} – ${printDay(periodEnd)}` : "—"}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Units</dt><dd>{units}</dd></div>
                        <div className="flex justify-between gap-2 border-t pt-2"><dt className="text-muted-foreground">Subtotal</dt><dd>{money(subtotal)}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{regime.taxLabel}</dt><dd>{money(tax)}</dd></div>
                        <div className="flex justify-between gap-2 border-t pt-2 text-base font-semibold"><dt>Total</dt><dd>{money(round(subtotal + tax))}</dd></div>
                    </dl>
                    <div className="hidden lg:flex flex-col gap-2">
                        {actions(false)}
                        {sendHint && <p className="text-xs text-muted-foreground">{sendHint}.</p>}
                        <Button type="button" variant="ghost" onClick={() => leave("/sales/rental")}>Cancel</Button>
                    </div>
                </aside>

                <div className="lg:hidden sticky bottom-0 -mx-4 sm:-mx-8 border-t bg-background/95 backdrop-blur px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">Total</p>
                        <p className="font-semibold tabular-nums">{money(round(subtotal + tax))}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">{actions(true)}</div>
                </div>
            </form>
        </div>
    )
}

function RentalLine({ index, line, options, per, regime, amount, preview, checking, onChange, onRemove }: {
    index: number
    line: Line
    options: RentalOption[]
    per: string
    regime: Regime
    amount: string
    preview?: Preview
    checking: boolean
    onChange: (patch: Partial<Line>) => void
    onRemove?: () => void
}) {
    const id = useId()
    const [scan, setScan] = useState("")
    const option = options.find((o) => o.key === line.option)
    const add = () => {
        const s = scan.trim()
        if (!s) return
        setScan("")
        if (line.serials.some((x) => x.toLowerCase() === s.toLowerCase())) return toast.info(`${s} is already on this line`)
        const serials = [...line.serials, s]
        onChange({ serials, quantity: String(Math.max(Number(line.quantity) || 0, serials.length)) })
    }
    // Scanners type the serial and press Enter: add it, without submitting the form (not while an IME is composing)
    const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key !== "Enter") return
        e.preventDefault()
        if (e.nativeEvent.isComposing || e.keyCode === 229) return
        add()
    }
    const serials = preview?.units.flatMap((u) => (u.serialNumber ? [u.serialNumber] : [])) ?? []
    const noSerial = preview ? preview.units.length - serials.length : 0
    const short = preview && preview.units.length < preview.wanted ? preview.wanted - preview.units.length : 0
    const out = preview?.units.filter((u) => u.out) ?? []

    return (
        <li className="rounded-md border p-3 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Item {index + 1}</p>
                {onRemove && (
                    <Button type="button" variant="ghost" size="icon" onClick={onRemove} aria-label={`Remove item ${index + 1}`}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                )}
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_6rem_8rem_6rem]">
                <div className="space-y-1.5">
                    <Label htmlFor={`${id}-what`}>What to rent</Label>
                    <Select
                        value={line.option}
                        onValueChange={(v) => {
                            // The item's own description fills in, unless one was typed for this line
                            const was = options.find((o) => o.key === line.option)?.description ?? ""
                            const typed = line.description.trim() !== "" && line.description !== was
                            onChange({ option: v, serials: [], ...(typed ? {} : { description: options.find((o) => o.key === v)?.description ?? "" }) })
                        }}
                    >
                        <SelectTrigger id={`${id}-what`} className="w-full"><SelectValue placeholder="Choose an item or model" /></SelectTrigger>
                        <SelectContent>
                            {options.map((o) => (
                                <SelectItem key={o.key} value={o.key}>
                                    {o.label}{o.detail && o.detail !== o.label ? ` · ${o.detail}` : ""} · {o.free} free
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor={`${id}-qty`}>Units</Label>
                    <Input id={`${id}-qty`} inputMode="numeric" value={line.quantity} onChange={(e) => onChange({ quantity: e.target.value.replace(/[^\d]/g, "") })} />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor={`${id}-rate`}>Rate {per}</Label>
                    <Input id={`${id}-rate`} inputMode="decimal" value={line.rate} onChange={(e) => onChange({ rate: e.target.value.replace(/[^\d.]/g, "") })} />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor={`${id}-tax`}>{regime.taxLabel} %</Label>
                    <Select value={line.taxRate} onValueChange={(v) => onChange({ taxRate: v })}>
                        <SelectTrigger id={`${id}-tax`} className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {[...new Set([...regime.standardRates, regime.defaultRate])].sort((a, b) => a - b).map((r) => <SelectItem key={r} value={String(r)}>{r}%</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
            </div>

            <div className="space-y-1.5">
                <Label htmlFor={`${id}-desc`}>Description <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <Textarea id={`${id}-desc`} name={`${id}-desc`} rows={2} maxLength={1000} value={line.description} onChange={(e) => onChange({ description: e.target.value })} aria-describedby={`${id}-desc-hint`} />
                <p id={`${id}-desc-hint`} className="text-xs text-muted-foreground">Specification or configuration, printed under the item name on the invoice.</p>
            </div>

            {option && (
                <div className="space-y-2">
                    <div className="flex flex-wrap items-end gap-2">
                        <div className="space-y-1.5 grow sm:grow-0 sm:w-64">
                            <Label htmlFor={`${id}-scan`}>Scan or type a serial number</Label>
                            <Input id={`${id}-scan`} value={scan} onChange={(e) => setScan(e.target.value)} onKeyDown={onKey}
                                autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="done" aria-describedby={`${id}-units`} />
                        </div>
                        <Button type="button" variant="outline" onClick={add}>Add</Button>
                    </div>
                    {line.serials.length > 0 && (
                        <ul aria-label="Serial numbers chosen" className="flex flex-wrap gap-1.5">
                            {line.serials.map((s) => (
                                <li key={s} className="inline-flex items-center gap-1 rounded-md border bg-muted/50 pl-2 text-xs">
                                    {s}
                                    <button type="button" className="rounded p-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Remove ${s}`}
                                        onClick={() => onChange({ serials: line.serials.filter((x) => x !== s) })}>
                                        <X className="h-3 w-3" aria-hidden="true" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <div id={`${id}-units`} className="text-sm" aria-live="polite">
                        {checking ? (
                            <p className="text-muted-foreground">Checking units…</p>
                        ) : preview ? (
                            <>
                                {serials.length > 0 && <p><span className="text-muted-foreground">S/N:</span> {compressSerials(serials)}{serials.length > 1 ? ` (${serials.length})` : ""}</p>}
                                {noSerial > 0 && <p className="text-muted-foreground">{noSerial} unit{noSerial === 1 ? "" : "s"} without a serial number</p>}
                                {short > 0 && <p className="text-destructive">Only {preview.units.length} free of {preview.wanted}: {short} short</p>}
                                {out.length > 0 && <p className="text-destructive">Out on rent now: {out.map((u) => u.serialNumber ?? u.assetCode).join(", ")}</p>}
                            </>
                        ) : null}
                    </div>
                </div>
            )}
            <p className="text-sm text-right tabular-nums"><span className="text-muted-foreground">Amount </span>{amount}</p>
        </li>
    )
}
