"use client"
import { LineDiscountInput } from "@/components/sales/line-discount-input"
import { SalespersonSelect } from "@/components/sales/salesperson-select"
import { invoiceDiscountFraction, lineNetAmount, roundMoney } from "@/lib/gst-engine"
import { getCurrencySymbol } from "@/lib/utils"
import { useTaxRegime } from "@/hooks/use-tax-regime"
import { getNextOrderNumber } from "@/app/actions/sales/orders"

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
export interface OrderLineItem {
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

export type SalesOrderStatus = "DRAFT" | "CONFIRMED" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED"

export interface OrderFormData {
    id?: string
    orderNumber: string
    customerName: string
    customerEmail: string
    orderDate: string
    expectedDate: string
    reference: string
    /** Team member credited with the sale; "" = none */
    salespersonId?: string
    status: SalesOrderStatus
    lineItems: OrderLineItem[]
    notes: string
    termsAndConditions: string
    discount: number
    discountType: "PERCENT" | "FIXED"
    contactId?: string | null
    quoteId?: string | null
}

export const defaultOrderForm: OrderFormData = {
    orderNumber: "",
    customerName: "",
    customerEmail: "",
    orderDate: new Date().toISOString().split("T")[0],
    expectedDate: "",
    reference: "",
    status: "DRAFT",
    lineItems: [],
    notes: "",
    termsAndConditions: "1. Payment due within 30 days of invoice date unless otherwise specified.\n2. Goods remain property of the company until fully paid.\n3. Refer to standard return policy for any discrepancies.",
    discount: 0,
    discountType: "PERCENT",
    contactId: null,
    quoteId: null,
}

const emptyLineItem: OrderLineItem = {
    id: "",
    productName: "",
    description: "",
    qty: 1,
    unitPrice: 0,
    taxPercent: 18,
}

/* ── Helpers ── */
/** After the line's own discount, as the server works it out (document-totals.ts) */
function lineTotal(item: OrderLineItem) {
    return lineNetAmount(Number(item.qty) || 0, Number(item.unitPrice) || 0, item.discount, item.discountType)
}
function lineTax(item: OrderLineItem) {
    return lineTotal(item) * (item.taxPercent / 100)
}

interface OrderFormProps {
    initialData?: OrderFormData | null
    /** Saves and opens the document; `send` also emails it */
    onSave: (data: OrderFormData, opts: { send: boolean }) => Promise<boolean>
}

export function OrderForm({ initialData, onSave }: OrderFormProps) {
    // Starting data without an id (e.g. a customer picked from their page) is still a new document
    const mode = initialData?.id ? "edit" : "create"
    const [form, setForm] = useState<OrderFormData>(initialData || defaultOrderForm)
    const [prevInitialData, setPrevInitialData] = useState(initialData)
 
    // Synchronize state with props during render instead of effect to avoid cascading renders (React 19)
    if (initialData !== prevInitialData) {
        setPrevInitialData(initialData)
        setForm(initialData || defaultOrderForm)
    }
 
    useEffect(() => {
        if (!initialData?.id && !form.orderNumber) {
            // Next number in the business's order series
            getNextOrderNumber().then((orderNumber) => setForm(prev => (prev.orderNumber ? prev : { ...prev, orderNumber }))).catch(() => {})
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- fetch the next number once per form; form.orderNumber only guards against overwriting it
    }, [initialData])

    const update = <K extends keyof OrderFormData>(field: K, value: OrderFormData[K]) => {
        setForm((prev) => ({ ...prev, [field]: value }))
    }

    /* ── Line Item CRUD ── */
    const addLineItem = () => {
        const newItem: OrderLineItem = { ...emptyLineItem, taxPercent: defaultRate, id: crypto.randomUUID() }
        update("lineItems", [...form.lineItems, newItem])
    }

    const updateLineItem = (id: string, field: keyof OrderLineItem, value: OrderLineItem[keyof OrderLineItem]) => {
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
                <Button variant="ghost" size="icon" onClick={() => leave("/sales/orders")} aria-label="Back">
                    <ArrowLeft className="h-5 w-5" />
                </Button>
                <div>
                    <h2 className="text-3xl font-semibold tracking-tight">
                        {mode === "create" ? "New Sales Order" : "Edit Sales Order"}
                    </h2>
                    <p className="text-sm text-muted-foreground mt-1">
                        {mode === "create"
                            ? "Create a new sales order for a customer"
                            : `Editing: ${form.orderNumber} — ${form.customerName}`}
                    </p>
                </div>
            </div>

            {/* Everything on one page: the sections on the left, the running total and Save on the right */}
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] items-start">
                <div className="space-y-6 min-w-0">
                    {/* ── 1. Customer & details ── */}
                    <section aria-labelledby="sec-details" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
                        <h3 id="sec-details" className="text-base font-semibold">1. Customer &amp; order details</h3>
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
                                <Label htmlFor="orderNumber">Order Number</Label>
                                <Input
                                    id="orderNumber"
                                    value={form.orderNumber}
                                    onChange={(e) => update("orderNumber", e.target.value)}
                                    placeholder="Enter order number"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label id="status-label">Status</Label>
                                <div className="flex gap-2 flex-wrap" role="group" aria-labelledby="status-label">
                                    {(["DRAFT", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"] as const).map((s) => (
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
                                <Label htmlFor="orderDate">Order Date</Label>
                                <Input
                                    id="orderDate"
                                    type="date"
                                    value={form.orderDate}
                                    onChange={(e) => update("orderDate", e.target.value)}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="expectedDate">Expected delivery date</Label>
                                <Input
                                    id="expectedDate"
                                    type="date"
                                    value={form.expectedDate}
                                    onChange={(e) => update("expectedDate", e.target.value)}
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
                                    No items added yet. Click &quot;Add Item&quot; to start building the order.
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
                <aside aria-label="Sales Order total" className="rounded-lg border bg-card p-4 sm:p-5 space-y-4 lg:sticky lg:top-4">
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
                        <Button onClick={() => handleSave()} disabled={saving}>{saving ? "Saving…" : mode === "create" ? "Save Order" : "Update Order"}</Button>
                        <Button variant="secondary" onClick={() => handleSave(true)} disabled={saving || !form.customerEmail.trim()} title={sendHint}>Save and send</Button>
                        {sendHint && <p className="text-xs text-muted-foreground">{sendHint}.</p>}
                        <Button variant="outline" onClick={() => leave("/sales/orders")}>Cancel</Button>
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
                    <Button variant="outline" onClick={() => leave("/sales/orders")}>Cancel</Button>
                    <Button variant="secondary" onClick={() => handleSave(true)} disabled={saving || !form.customerEmail.trim()} title={sendHint}>Save and send</Button>
                    <Button onClick={() => handleSave()} disabled={saving}>{saving ? "Saving…" : mode === "create" ? "Save" : "Update"}</Button>
                </div>
            </div>
        </div>
    )
}
