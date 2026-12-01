"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PAYMENT_TERMS, paymentTermsName, type PaymentTerms } from "@/lib/payment-terms"
import React, { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { updateInvoiceDesign } from "@/app/actions/sales/invoices"
import { unwrap } from "@/lib/action-result"
import {
    DESIGN_LIMITS,
    INVOICE_SECTIONS,
    invoiceDesignProblem,
    type InvoiceDesign,
} from "@/lib/invoice-design"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { SlidersHorizontal, RotateCcw } from "lucide-react"

/** Dark enough for white text and for text on white (all pass the 3:1 check) */
const PRESETS = ["#4f46e5", "#1d4ed8", "#0f766e", "#15803d", "#b91c1c", "#c2410c", "#7e22ce", "#1e293b"]

interface Props {
    design: InvoiceDesign
    onChange: (design: InvoiceDesign) => void
    /** The template's own colour, shown when no brand colour is chosen */
    templateColor: string
    canEdit: boolean
}

export function InvoiceDesignPanel({ design, onChange, templateColor, canEdit }: Props) {
    const router = useRouter()
    const [saving, startSaving] = useTransition()
    const [dirty, setDirty] = useState(false)
    const problem = invoiceDesignProblem(design)

    const set = (patch: Partial<InvoiceDesign>) => {
        onChange({ ...design, ...patch })
        setDirty(true)
    }

    const save = () =>
        startSaving(async () => {
            try {
                onChange(unwrap(await updateInvoiceDesign(design)))
                setDirty(false)
                toast.success("Invoice design saved. It applies to every invoice and PDF.")
                router.refresh()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Could not save the invoice design")
            }
        })

    return (
        <Card className="border shadow-xs">
            <CardHeader className="p-4 border-b bg-muted/30">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-primary" /> Customise
                </CardTitle>
                <CardDescription className="text-xs">
                    {canEdit
                        ? "Applies to all five layouts, the on-screen invoice, the PDF and emailed invoices."
                        : "Only an admin of this business can change the invoice design."}
                </CardDescription>
            </CardHeader>

            <CardContent className="p-4 space-y-6">
                <fieldset disabled={!canEdit || saving} className="space-y-6">
                    {/* Brand colour */}
                    <section className="space-y-2">
                        <Label className="text-sm font-semibold">Brand colour</Label>
                        <div className="flex flex-wrap items-center gap-2">
                            {PRESETS.map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    aria-label={`Use colour ${c}`}
                                    aria-pressed={design.accentColor === c}
                                    onClick={() => set({ accentColor: c })}
                                    className={`h-7 w-7 rounded-full border-2 ${design.accentColor === c ? "border-foreground" : "border-transparent"}`}
                                    style={{ backgroundColor: c }}
                                />
                            ))}
                            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <input
                                    type="color"
                                    aria-label="Pick any colour"
                                    value={design.accentColor || templateColor}
                                    onChange={(e) => set({ accentColor: e.target.value })}
                                    className="h-7 w-9 cursor-pointer rounded border bg-transparent"
                                />
                                {design.accentColor || "Template colour"}
                            </label>
                            {design.accentColor && (
                                <Button type="button" variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => set({ accentColor: null })}>
                                    <RotateCcw className="h-3 w-3" /> Use template colour
                                </Button>
                            )}
                        </div>
                    </section>

                    {/* Sections */}
                    <section className="space-y-2">
                        <Label className="text-sm font-semibold">Show on the invoice</Label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                            {INVOICE_SECTIONS.map((sec) => (
                                <label key={sec.key} className="flex items-center justify-between gap-3 text-sm py-1">
                                    <span>{sec.label}</span>
                                    <Switch
                                        checked={design.show[sec.key]}
                                        onCheckedChange={(v) => set({ show: { ...design.show, [sec.key]: v } })}
                                    />
                                </label>
                            ))}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Bank details and amount in words appear on the PDF. A section only shows when the invoice has something to put in it.
                        </p>
                    </section>

                    {/* Text */}
                    <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="design-title" className="text-sm font-semibold">Document title</Label>
                            <Input
                                id="design-title"
                                value={design.title}
                                maxLength={DESIGN_LIMITS.title}
                                placeholder="Leave empty for your country's standard title"
                                onChange={(e) => set({ title: e.target.value })}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="design-footer" className="text-sm font-semibold">Footer line</Label>
                            <Input
                                id="design-footer"
                                value={design.footer}
                                maxLength={DESIGN_LIMITS.footer}
                                placeholder="Printed at the bottom of every invoice"
                                onChange={(e) => set({ footer: e.target.value })}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="design-payment-terms" className="text-sm font-semibold">Default payment terms</Label>
                            <Select value={design.defaultPaymentTerms ?? "NONE"} onValueChange={(v) => set({ defaultPaymentTerms: v === "NONE" ? null : (v as PaymentTerms) })}>
                                <SelectTrigger id="design-payment-terms" className="w-full"><SelectValue>{design.defaultPaymentTerms ? paymentTermsName(design.defaultPaymentTerms) : "None (set the due date by hand)"}</SelectValue></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="NONE">None (set the due date by hand)</SelectItem>
                                    {PAYMENT_TERMS.filter((t) => t.code !== "CUSTOM").map((t) => (
                                        <SelectItem key={t.code} value={t.code}>{t.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">Sets the due date on new invoices. A customer&apos;s own terms come first.</p>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="design-notes" className="text-sm font-semibold">Default notes</Label>
                            <Textarea
                                id="design-notes"
                                rows={4}
                                value={design.defaultNotes}
                                maxLength={DESIGN_LIMITS.defaultNotes}
                                placeholder="Filled in on new invoices; can be changed on each invoice"
                                onChange={(e) => set({ defaultNotes: e.target.value })}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="design-terms" className="text-sm font-semibold">Default terms &amp; conditions</Label>
                            <Textarea
                                id="design-terms"
                                rows={4}
                                value={design.defaultTerms}
                                maxLength={DESIGN_LIMITS.defaultTerms}
                                placeholder="Filled in on new invoices; can be changed on each invoice"
                                onChange={(e) => set({ defaultTerms: e.target.value })}
                            />
                        </div>
                    </section>
                </fieldset>

                {canEdit && (
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        {problem && <p role="alert" className="text-xs text-destructive mr-auto">{problem}</p>}
                        {dirty && !problem && <p className="text-xs text-muted-foreground mr-auto">Unsaved changes: the preview shows them.</p>}
                        <Button type="button" size="sm" onClick={save} disabled={saving || !dirty || !!problem}>
                            {saving ? "Saving…" : "Save design"}
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    )
}
