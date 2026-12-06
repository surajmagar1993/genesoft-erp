"use client"
import { LineDiscountInput } from "@/components/sales/line-discount-input"
import { SalespersonSelect } from "@/components/sales/salesperson-select"
import { invoiceDiscountFraction, lineNetAmount, roundMoney } from "@/lib/gst-engine"
import { getCurrencySymbol } from "@/lib/utils"
import { useTaxRegime } from "@/hooks/use-tax-regime"
import { getNextQuoteNumber } from "@/app/actions/sales/quotes"

import { useState, useEffect } from "react"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { ArrowLeft, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { CustomerPicker } from "@/components/sales/customer-picker"

/* ── Types ── */
export interface QuoteLineItem {
    id: string
    productName: string
    description: string
    qty: number
    unitPrice: number
    taxPercent: number
    /** The line's own discount, before the document discount and tax */
    discount?: number
    discountType?: "PERCENT" | "FIXED"
}

export type QuoteStatus = "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED"

export interface QuoteFormData {
    id?: string
    quoteNumber: string
    customerName: string
    customerEmail: string
    quoteDate: string
    validUntil: string
    reference: string
    /** Team member credited with the sale; "" = none */
    salespersonId?: string
    status: QuoteStatus
    lineItems: QuoteLineItem[]
    notes: string
    termsAndConditions: string
    discount: number
    discountType: "PERCENT" | "FIXED"
    contactId?: string | null
}

export const defaultQuoteForm: QuoteFormData = {
    quoteNumber: "",
    customerName: "",
    customerEmail: "",
    quoteDate: new Date().toISOString().split("T")[0],
    validUntil: "",
    reference: "",
    status: "DRAFT",
    lineItems: [],
    notes: "",
    termsAndConditions: "1. Payment due within 30 days of invoice date.\n2. Prices are exclusive of applicable taxes unless otherwise stated.\n3. This quotation is valid for the period mentioned above.",
    discount: 0,
    discountType: "PERCENT",
    contactId: null,
}

const emptyLineItem: QuoteLineItem = {
    id: "",
    productName: "",
    description: "",
    qty: 1,
    unitPrice: 0,
    taxPercent: 18,
}

/* ── Helpers ── */
/** After the line's own discount, as the server works it out (document-totals.ts) */
function lineTotal(item: QuoteLineItem) {
    return lineNetAmount(Number(item.qty) || 0, Number(item.unitPrice) || 0, item.discount, item.discountType)
}
function lineTax(item: QuoteLineItem) {
    return lineTotal(item) * (item.taxPercent / 100)
}

interface QuoteFormProps {
    initialData?: QuoteFormData | null
    /** Saves and opens the document; `send` also emails it */
    onSave: (data: QuoteFormData, opts: { send: boolean }) => Promise<boolean>
}

export function QuoteForm({ initialData, onSave }: QuoteFormProps) {
    // Starting data without an id (e.g. a customer picked from their page) is still a new document
    const mode = initialData?.id ? "edit" : "create"
    const [form, setForm] = useState<QuoteFormData>(initialData || defaultQuoteForm)
    const [prevInitialData, setPrevInitialData] = useState(initialData)
 
    // Synchronize state with props during render instead of effect to avoid cascading renders (React 19)
    if (initialData !== prevInitialData) {
        setPrevInitialData(initialData)
        setForm(initialData || defaultQuoteForm)
    }
 
    useEffect(() => {
        if (!initialData?.id && !form.quoteNumber) {
            // Generate temporary business ID on client-side mount only
            getNextQuoteNumber().then((quoteNumber) => setForm(prev => (prev.quoteNumber ? prev : { ...prev, quoteNumber }))).catch(() => {})
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- fetch the next number once per form; form.quoteNumber only guards against overwriting it
    }, [initialData])

    const update = <K extends keyof QuoteFormData>(field: K, value: QuoteFormData[K]) => {
        setForm((prev) => ({ ...prev, [field]: value }))
    }

    /* ── Line Item CRUD ── */
    const addLineItem = () => {
        const newItem: QuoteLineItem = { ...emptyLineItem, taxPercent: defaultRate, id: crypto.randomUUID() }
        update("lineItems", [...form.lineItems, newItem])
    }

    const updateLineItem = (id: string, field: keyof QuoteLineItem, value: QuoteLineItem[keyof QuoteLineItem]) => {
        update(
            "lineItems",
            form.lineItems.map((li) => (li.id === id ? { ...li, [field]: value } : li))
        )
    }

    const removeLineItem = (id: string) => {
        update("lineItems", form.lineItems.filter((li) => li.id !== id))
    }

    /* ── Totals ── */
    // Same maths as the server (discount before tax): src/lib/document-totals.ts
    const subtotal = form.lineItems.reduce((sum, li) => sum + lineTotal(li), 0)
    const discountFraction = invoiceDiscountFraction(
        form.lineItems.map((li) => ({ qty: Number(li.qty) || 0, unitPrice: Number(li.unitPrice) || 0, discount: li.discount, discountType: li.discountType })),
        Number(form.discount) || 0,
        form.discountType
    )
    const totalTax = form.lineItems.reduce((sum, li) => sum + roundMoney(lineTax(li) * (1 - discountFraction)), 0)
    const discountAmount = roundMoney(subtotal * discountFraction)
    const grandTotal = roundMoney(subtotal + totalTax - discountAmount)

    const { formatMoney: formatCurrency, taxLabel, defaultRate, regime } = useTaxRegime()

    const [saving, setSaving] = useState(false)
    const { leave, trackProps } = useUnsavedChanges(form)
    const sendHint = form.customerEmail.trim() ? undefined : "Add the customer's email to send"

    const handleSave = (send = false) => {
        if (saving) return
        if (!form.contactId || !form.customerName.trim()) {
            toast.error("Choose the customer from your contacts.")
            return
        }
        if (form.lineItems.length === 0) {
            toast.error("Add at least one line item.")
            return
        }
        setSaving(true)
        // Buttons stay off after a successful save, while the page moves to the saved document
        onSave(form, { send }).then((ok) => { if (!ok) setSaving(false) }, () => setSaving(false))
    }

    return (
        <div className="flex-1 space-y-6 p-4 sm:p-8 pt-6" {...trackProps}>
            {/* Header */}
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="icon" onClick={() => leave("/sales/quotes")} aria-label="Back">
                    <ArrowLeft className="h-5 w-5" />
                </Button>
                <div>
                    <h2 className="text-3xl font-semibold tracking-tight">
                        {mode === "create" ? "New Quotation" : "Edit Quotation"}
                    </h2>
                    <p className="text-sm text-muted-foreground mt-1">
                        {mode === "create"
                            ? "Create a new quotation for a customer"
                            : `Editing: ${form.quoteNumber} — ${form.customerName}`}
                    </p>
                </div>
            </div>

            {/* Everything on one page: the sections on the left, the running total and Save on the right */}
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] items-start">
                <div className="space-y-6 min-w-0">
                    {/* ── 1. Customer & details ── */}
                    <section aria-labelledby="sec-details" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
                        <h3 id="sec-details" className="text-base font-semibold">1. Customer &amp; quote details</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="customerName">Customer *</Label>
                                <CustomerPicker
                                    id="customerName"
                                    contactId={form.contactId}
                                    customerName={form.customerName}
                                    onChange={(c) => setForm((prev) => ({ ...prev, contactId: c.contactId, customerName: c.customerName, customerEmail: c.customerEmail }))}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="customerEmail">Customer Email</Label>
                                <Input
                                    id="customerEmail"
                                    type="email"
                                    value={form.customerEmail}
                                    onChange={(e) => update("customerEmail", e.target.value)}
                                    placeholder="Enter customer email"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="quoteNumber">Quote Number</Label>
                                <Input
                                    id="quoteNumber"
                                    value={form.quoteNumber}
                                    onChange={(e) => update("quoteNumber", e.target.value)}
                                    placeholder="Enter quote number"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label id="status-label">Status</Label>
                                <div className="flex gap-2 flex-wrap" role="group" aria-labelledby="status-label">
                                    {(["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"] as const).map((s) => (
                                        <Button
                                            key={s}
                                            type="button"
                                            size="sm"
                                            variant={form.status === s ? "default" : "outline"}
                                            aria-pressed={form.status === s}
                                            className="h-8 px-3 text-xs capitalize"
                                            onClick={() => update("status", s)}
                                        >
                                            {s.toLowerCase()}
                                        </Button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="quoteDate">Quote Date</Label>
                                <Input
                                    id="quoteDate"
                                    type="date"
                                    value={form.quoteDate}
                                    onChange={(e) => update("quoteDate", e.target.value)}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="validUntil">Valid Until</Label>
                                <Input
                                    id="validUntil"
                                    type="date"
                                    value={form.validUntil}
                                    onChange={(e) => update("validUntil", e.target.value)}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="reference">Reference / PO Number</Label>
                                <Input
                                    id="reference"
                                    value={form.reference}
                                    onChange={(e) => update("reference", e.target.value)}
                                    placeholder="Enter PO number"
                                />
                            </div>
                            <SalespersonSelect value={form.salespersonId ?? ""} onChange={(v) => update("salespersonId", v || undefined)} />
                        </div>
                    </section>

                    {/* ── 2. Items ── */}
                    <section aria-labelledby="sec-items" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 id="sec-items" className="text-base font-semibold">2. Items</h3>
                            <Button size="sm" variant="outline" onClick={addLineItem} disabled={!regime}>
                                <Plus className="h-4 w-4 mr-1" /> Add Item
                            </Button>
                        </div>

                        {form.lineItems.length === 0 ? (
                            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-10 text-center">
                                <p className="text-sm text-muted-foreground mb-3">
                                    No items added yet. Click &quot;Add Item&quot; to start building the quote.
                                </p>
                                <Button size="sm" onClick={addLineItem} disabled={!regime}>
                                    <Plus className="h-4 w-4 mr-1" /> Add First Item
                                </Button>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {form.lineItems.map((item) => (
                                    // Two lines: what it is, then the numbers. Each field has its own label.
                                    <div key={item.id} className="grid grid-cols-2 sm:grid-cols-6 gap-x-2 gap-y-2 items-end rounded-md border p-3">
                                        <div className="col-span-2 sm:col-span-3 space-y-1">
                                            <Label htmlFor={`name-${item.id}`} className="text-xs text-muted-foreground">Product / service</Label>
                                            <Input
                                                id={`name-${item.id}`}
                                                value={item.productName}
                                                onChange={(e) => updateLineItem(item.id, "productName", e.target.value)}
                                                placeholder="Product name"
                                                className="text-sm"
                                            />
                                        </div>
                                        <div className="col-span-2 sm:col-span-3 space-y-1">
                                            <Label htmlFor={`desc-${item.id}`} className="text-xs text-muted-foreground">Description</Label>
                                            <Input
                                                id={`desc-${item.id}`}
                                                value={item.description}
                                                onChange={(e) => updateLineItem(item.id, "description", e.target.value)}
                                                placeholder="Details"
                                                className="text-sm"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor={`qty-${item.id}`} className="text-xs text-muted-foreground">Qty</Label>
                                            <Input
                                                id={`qty-${item.id}`}
                                                type="number"
                                                min={1}
                                                value={item.qty}
                                                onChange={(e) => updateLineItem(item.id, "qty", Number(e.target.value))}
                                                className="text-sm"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor={`price-${item.id}`} className="text-xs text-muted-foreground">Unit price</Label>
                                            <Input
                                                id={`price-${item.id}`}
                                                type="number"
                                                min={0}
                                                value={item.unitPrice}
                                                onChange={(e) => updateLineItem(item.id, "unitPrice", Number(e.target.value))}
                                                className="text-sm"
                                            />
                                        </div>
                                        <LineDiscountInput
                                            id={`disc-${item.id}`}
                                            value={item.discount}
                                            type={item.discountType}
                                            currencySymbol={regime?.currency ? getCurrencySymbol(regime.currency) : "Amt"}
                                            onChange={(discount, discountType) => update("lineItems", form.lineItems.map((li) => (li.id === item.id ? { ...li, discount, discountType } : li)))}
                                        />
                                        <div className="space-y-1">
                                            <Label htmlFor={`tax-${item.id}`} className="text-xs text-muted-foreground">{taxLabel} %</Label>
                                            <Input
                                                id={`tax-${item.id}`}
                                                type="number"
                                                min={0}
                                                max={100}
                                                value={item.taxPercent}
                                                onChange={(e) => updateLineItem(item.id, "taxPercent", Number(e.target.value))}
                                                className="text-sm"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <p className="text-xs text-muted-foreground">Amount</p>
                                            <p className="h-9 flex items-center text-sm font-semibold tabular-nums">{formatCurrency(lineTotal(item) + lineTax(item))}</p>
                                        </div>
                                        <div className="flex justify-end">
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-9 w-9"
                                                onClick={() => removeLineItem(item.id)}
                                                aria-label={`Remove ${item.productName || "item"}`}
                                            >
                                                <Trash2 className="h-4 w-4 text-destructive" />
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                                <Button size="sm" variant="outline" onClick={addLineItem} disabled={!regime}>
                                    <Plus className="h-4 w-4 mr-1" /> Add Another Item
                                </Button>
                            </div>
                        )}
                    </section>

                    {/* ── 3. Notes & terms ── */}
                    <section aria-labelledby="sec-terms" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
                        <h3 id="sec-terms" className="text-base font-semibold">3. Notes &amp; terms</h3>
                        <div className="space-y-2">
                            <Label htmlFor="notes">Internal notes</Label>
                            <Textarea
                                id="notes"
                                value={form.notes}
                                onChange={(e) => update("notes", e.target.value)}
                                placeholder="Notes for your team"
                                rows={3}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="termsAndConditions">Terms &amp; Conditions</Label>
                            <Textarea
                                id="termsAndConditions"
                                value={form.termsAndConditions}
                                onChange={(e) => update("termsAndConditions", e.target.value)}
                                rows={5}
                            />
                        </div>
                    </section>
                </div>

                {/* ── Summary: stays in view while scrolling on wide screens ── */}
                <aside aria-label="Quotation total" className="rounded-lg border bg-card p-4 sm:p-5 space-y-4 lg:sticky lg:top-4">
                    <h3 className="text-base font-semibold">Summary</h3>
                    <div className="space-y-2">
                        <Label htmlFor="discount">Discount</Label>
                        <div className="flex gap-2">
                            <Input
                                id="discount"
                                type="number"
                                min={0}
                                value={form.discount}
                                onChange={(e) => update("discount", Number(e.target.value))}
                                className="flex-1"
                            />
                            <div className="flex gap-1" role="group" aria-label="Discount type">
                                {(["PERCENT", "FIXED"] as const).map((dt) => (
                                    <Button
                                        key={dt}
                                        type="button"
                                        size="sm"
                                        variant={form.discountType === dt ? "default" : "outline"}
                                        aria-pressed={form.discountType === dt}
                                        aria-label={dt === "PERCENT" ? "Percent" : "Fixed amount"}
                                        className="h-9 px-3"
                                        onClick={() => update("discountType", dt)}
                                    >
                                        {dt === "PERCENT" ? "%" : getCurrencySymbol(regime?.currency || "INR")}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    </div>
                    <dl className="space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-muted-foreground">Items</dt><dd>{form.lineItems.length}</dd></div>
                        <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatCurrency(subtotal)}</dd></div>
                        {discountAmount > 0 && (
                            <div className="flex justify-between text-green-700 dark:text-green-400"><dt>Discount</dt><dd>-{formatCurrency(discountAmount)}</dd></div>
                        )}
                        <div className="flex justify-between"><dt className="text-muted-foreground">{taxLabel}</dt><dd>{formatCurrency(totalTax)}</dd></div>
                        <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>Grand Total</dt><dd>{formatCurrency(grandTotal)}</dd></div>
                    </dl>
                    <div className="hidden lg:flex flex-col gap-2">
                        <Button onClick={() => handleSave()} disabled={saving}>{saving ? "Saving…" : mode === "create" ? "Save Quote" : "Update Quote"}</Button>
                        <Button variant="secondary" onClick={() => handleSave(true)} disabled={saving || !form.customerEmail.trim()} title={sendHint}>Save and send</Button>
                        {sendHint && <p className="text-xs text-muted-foreground">{sendHint}.</p>}
                        <Button variant="outline" onClick={() => leave("/sales/quotes")}>Cancel</Button>
                    </div>
                </aside>
            </div>

            {/* Phones and tablets: total and Save always at the bottom of the screen */}
            <div className="lg:hidden sticky bottom-0 -mx-4 sm:-mx-8 border-t bg-background/95 backdrop-blur px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">Grand Total</p>
                    <p className="font-semibold truncate">{formatCurrency(grandTotal)}</p>
                    {sendHint && <p className="text-xs text-muted-foreground">{sendHint}.</p>}
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" onClick={() => leave("/sales/quotes")}>Cancel</Button>
                    <Button variant="secondary" onClick={() => handleSave(true)} disabled={saving || !form.customerEmail.trim()} title={sendHint}>Save and send</Button>
                    <Button onClick={() => handleSave()} disabled={saving}>{saving ? "Saving…" : mode === "create" ? "Save" : "Update"}</Button>
                </div>
            </div>
        </div>
    )
}
