"use client"

import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { useTaxRegime } from "@/hooks/use-tax-regime"
import { useState, useEffect } from "react"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { BarcodeDisplay } from "@/components/inventory/barcode-display"
import { Barcode as BarcodeIcon, Sparkles } from "lucide-react"
import { toast } from "sonner"

export interface ProductFormData {
    id?: string
    type: "PRODUCT" | "SERVICE"
    name: string
    category: string
    brand: string
    modelNo: string
    serialNo: string
    sku: string
    barcode?: string
    hsnSacCode: string
    description: string
    customAttributes: { key: string; value: string }[]
    unitPrice: number
    currency: string
    unit: string
    taxGroupId: string
    stockQty: number
    isActive: boolean
    /** One item per model with a serial number for each unit; stock is then the count of serials */
    tracksSerials?: boolean
}

export const defaultProductForm: ProductFormData = {
    type: "PRODUCT",
    name: "",
    category: "",
    brand: "",
    modelNo: "",
    serialNo: "",
    sku: "",
    barcode: "",
    hsnSacCode: "",
    description: "",
    customAttributes: [],
    unitPrice: 0,
    currency: "",
    unit: "Nos",
    taxGroupId: "",
    stockQty: 0,
    isActive: true,
}

interface ProductFormProps {
    initialData?: ProductFormData | null
    onSave: (data: ProductFormData) => void
}

export function ProductForm({ initialData, onSave }: ProductFormProps) {
    const { regime } = useTaxRegime()
    const mode = initialData ? "edit" : "create"
    const [form, setForm] = useState<ProductFormData>(initialData || defaultProductForm)
    const [isSaving, setIsSaving] = useState(false)
    const [previewBarcodeType, setPreviewBarcodeType] = useState<"CODE128" | "QR">("CODE128")

    useEffect(() => {
        if (initialData) {
            let bVal = initialData.barcode || ""
            if (!bVal && initialData.customAttributes) {
                const entry = initialData.customAttributes.find((a) => a.key === "barcode")
                if (entry) bVal = entry.value
            }
            // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the product being edited
            setForm({ ...initialData, barcode: bVal })
        }
    }, [initialData])

    const update = (field: keyof ProductFormData, value: ProductFormData[keyof ProductFormData]) => {
        setForm((prev) => ({ ...prev, [field]: value }))
    }

    const generateBarcode = () => {
        const randomDigits = Math.floor(100000000 + Math.random() * 900000000).toString()
        const code = `890${randomDigits}`
        update("barcode", code)
    }

    const handleSave = async () => {
        if (!form.name.trim()) {
            toast.error("Product Name is required.")
            return
        }
        setIsSaving(true)
        try {
            const currentAttrs = [...(form.customAttributes || [])]
            const filteredAttrs = currentAttrs.filter((a) => a.key !== "barcode")
            if (form.barcode) {
                filteredAttrs.push({ key: "barcode", value: form.barcode })
            }
            await onSave({ ...form, customAttributes: filteredAttrs })
        } catch (err) {
            console.error("onSave failed:", err)
        } finally {
            setIsSaving(false)
        }
    }

    const { leave, trackProps } = useUnsavedChanges(form)

    return (
        <div className="flex-1 space-y-6 p-4 sm:p-8 pt-6" {...trackProps}>
            {/* Header */}
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="icon" onClick={() => leave("/sales/products")} aria-label="Back">
                    <ArrowLeft className="h-5 w-5" />
                </Button>
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">
                        {mode === "create" ? "New Product or Service" : "Edit Item"}
                    </h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        {mode === "create"
                            ? "Add a new product or service to your catalog"
                            : `Editing: ${form.name}`}
                    </p>
                </div>
            </div>

            {/* One page: every section in order */}
            <div className="space-y-6">

                    {/* ── Basic Info ── */}
                    <section aria-labelledby="sec-basic" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
<h3 id="sec-basic" className="text-base font-semibold">1. Basic info</h3>
                        <div className="space-y-2">
                            <Label>Item type</Label>
                            <div className="flex gap-2">
                                {(["PRODUCT", "SERVICE"] as const).map((t) => (
                                    <Badge
                                        key={t}
                                        variant={form.type === t ? "default" : "outline"}
                                        className="cursor-pointer px-4 py-1.5 text-sm"
                                        onClick={() => update("type", t)}
                                    >
                                        {t === "PRODUCT" ? "Goods" : "Service"}
                                    </Badge>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="name">Name *</Label>
                                <Input
                                    id="name"
                                    value={form.name}
                                    onChange={(e) => update("name", e.target.value)}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="category">Category</Label>
                                <Input
                                    id="category"
                                    value={form.category}
                                    onChange={(e) => update("category", e.target.value)}
                                    placeholder="Enter category"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="brand">Brand</Label>
                                <Input
                                    id="brand"
                                    value={form.brand}
                                    onChange={(e) => update("brand", e.target.value)}
                                    placeholder="Enter brand"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="modelNo">Model number</Label>
                                <Input
                                    id="modelNo"
                                    value={form.modelNo}
                                    onChange={(e) => update("modelNo", e.target.value)}
                                    placeholder="Enter model number"
                                />
                            </div>
                        </div>

                        {form.type === "PRODUCT" && (
                            <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
                                <div className="space-y-0.5">
                                    <Label htmlFor="tracksSerials" className="text-sm font-medium">Track serial numbers</Label>
                                    <p className="text-sm text-muted-foreground">
                                        {mode === "create"
                                            ? "One item for the model; each unit gets its own serial number on the item's page, and stock is the number of serials in stock."
                                            : form.tracksSerials
                                                ? "On: serial numbers and stock are managed on the item's page."
                                                : "Switch on from the item's page (Serial numbers), where the units in stock get their serials."}
                                    </p>
                                </div>
                                <Switch id="tracksSerials" checked={!!form.tracksSerials} disabled={mode === "edit"} onCheckedChange={(v) => update("tracksSerials", v)} />
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-4">
                            {!(form.type === "PRODUCT" && form.tracksSerials) && (
                                <div className="space-y-2">
                                    <Label htmlFor="serialNo">Serial number</Label>
                                    <Input
                                        id="serialNo"
                                        value={form.serialNo}
                                        onChange={(e) => update("serialNo", e.target.value)}
                                        placeholder="Enter serial number"
                                    />
                                </div>
                            )}
                            <div className="space-y-2">
                                <Label htmlFor="sku">SKU / item code</Label>
                                <Input
                                    id="sku"
                                    value={form.sku}
                                    onChange={(e) => update("sku", e.target.value)}
                                    placeholder="Enter SKU or item code"
                                />
                            </div>
                        </div>

                        {/* Barcode & QR Code Section */}
                        <div className="p-4 rounded-xl border border-border bg-muted space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                    <Label htmlFor="barcode" className="font-semibold flex items-center gap-1.5 text-foreground">
                                        <BarcodeIcon className="h-4 w-4 text-muted-foreground" />
                                        Barcode / EAN / UPC
                                    </Label>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                        Used for barcode scanning and inventory label printing. Falls back to SKU if blank.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="gap-1"
                                        onClick={generateBarcode}
                                    >
                                        <Sparkles className="h-3 w-3" />
                                        Auto-Generate
                                    </Button>
                                    <div className="flex rounded border p-0.5 bg-muted/40">
                                        <Button
                                            type="button"
                                            variant={previewBarcodeType === "CODE128" ? "default" : "ghost"}
                                            size="sm"
                                            className="h-6 px-2"
                                            onClick={() => setPreviewBarcodeType("CODE128")}
                                        >
                                            1D
                                        </Button>
                                        <Button
                                            type="button"
                                            variant={previewBarcodeType === "QR" ? "default" : "ghost"}
                                            size="sm"
                                            className="h-6 px-2"
                                            onClick={() => setPreviewBarcodeType("QR")}
                                        >
                                            QR
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                                <div className="md:col-span-2">
                                    <Input
                                        id="barcode"
                                        value={form.barcode || ""}
                                        onChange={(e) => update("barcode", e.target.value)}
                                        placeholder="Enter barcode or click Auto-Generate"
                                        className="font-mono text-sm bg-card"
                                    />
                                </div>
                                <div className="flex items-center justify-center p-2 rounded-lg bg-card border border-border min-h-[56px]">
                                    <BarcodeDisplay
                                        value={form.barcode || form.sku || "SAMPLE-CODE"}
                                        type={previewBarcodeType}
                                        width={160}
                                        height={45}
                                        showText={true}
                                        showActions={true}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="hsnSacCode">{regime?.mode === "IN_GST" ? "HSN / SAC code" : "Item tax code"}</Label>
                                <Input
                                    id="hsnSacCode"
                                    value={form.hsnSacCode}
                                    onChange={(e) => update("hsnSacCode", e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="description">Description</Label>
                            <Textarea
                                id="description"
                                value={form.description}
                                onChange={(e) => update("description", e.target.value)}
                                rows={3}
                            />
                        </div>
                    </section>

                    {/* ── Specifications ── */}
                    <section aria-labelledby="sec-specs" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
<h3 id="sec-specs" className="text-base font-semibold">2. Specifications</h3>
                        <div className="space-y-2">
                            <Label>Custom attributes</Label>
                            <p className="text-sm text-muted-foreground pb-2">
                                Add individual specifications based on the product requirement (e.g., Processor, RAM for Laptops).
                            </p>

                            {form.customAttributes.map((attr, index) => (
                                <div key={index} className="flex items-center gap-2 mb-2">
                                    <Input
                                        placeholder="Attribute name"
                                        value={attr.key}
                                        onChange={(e) => {
                                            const newAttrs = [...form.customAttributes]
                                            newAttrs[index].key = e.target.value
                                            update("customAttributes", newAttrs)
                                        }}
                                        className="w-1/3"
                                    />
                                    <Input
                                        placeholder="Attribute value"
                                        value={attr.value}
                                        onChange={(e) => {
                                            const newAttrs = [...form.customAttributes]
                                            newAttrs[index].value = e.target.value
                                            update("customAttributes", newAttrs)
                                        }}
                                        className="flex-1"
                                    />
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        aria-label="Remove this attribute"
                                        onClick={() => {
                                            const newAttrs = form.customAttributes.filter((_, i) => i !== index)
                                            update("customAttributes", newAttrs)
                                        }}
                                    >
                                        &times;
                                    </Button>
                                </div>
                            ))}

                            <Button
                                variant="secondary"
                                size="sm"
                                className="mt-2"
                                onClick={() => {
                                    update("customAttributes", [...form.customAttributes, { key: "", value: "" }])
                                }}
                            >
                                + Add Attribute
                            </Button>
                        </div>
                    </section>

                    {/* ── Pricing & Inventory ── */}
                    <section aria-labelledby="sec-pricing" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
<h3 id="sec-pricing" className="text-base font-semibold">3. Pricing &amp; inventory</h3>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="unitPrice">Unit price</Label>
                                <div className="relative">
                                    <span className="absolute left-3 top-2.5 text-sm text-muted-foreground">
                                        {form.currency || regime?.currency}
                                    </span>
                                    <Input
                                        id="unitPrice"
                                        type="number"
                                        className="pl-12"
                                        value={form.unitPrice || ""}
                                        onChange={(e) => update("unitPrice", parseFloat(e.target.value) || 0)}
                                    />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="currency">Currency</Label>
                                <Input
                                    id="currency"
                                    placeholder={regime?.currency || "Your business currency"}
                                    value={form.currency}
                                    onChange={(e) => update("currency", e.target.value.toUpperCase())}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="unit">Base unit of measurement</Label>
                                <Input
                                    id="unit"
                                    value={form.unit}
                                    onChange={(e) => update("unit", e.target.value)}
                                    placeholder="Enter unit of measurement"
                                />
                            </div>
                            {form.type === "PRODUCT" && !form.tracksSerials && (
                                <div className="space-y-2">
                                    <Label htmlFor="stockQty">Current stock qty</Label>
                                    <Input
                                        id="stockQty"
                                        type="number"
                                        value={form.stockQty || ""}
                                        onChange={(e) => update("stockQty", parseFloat(e.target.value) || 0)}
                                    />
                                </div>
                            )}
                        </div>
                    </section>

                    {/* ── Status & Meta ── */}
                    <section aria-labelledby="sec-meta" className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
<h3 id="sec-meta" className="text-base font-semibold">4. Status &amp; meta</h3>
                        <div className="flex items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                                <Label className="text-base">Active status</Label>
                                <p className="text-sm text-muted-foreground">
                                    Determines if this item can be selected in new Quotes or Invoices.
                                </p>
                            </div>
                            <Switch aria-label="Active status"
                                checked={form.isActive}
                                onCheckedChange={(v) => update("isActive", v)}
                            />
                        </div>
                    </section>
            </div>

            {/* Save stays at the bottom of the screen while scrolling */}
            <div className="sticky bottom-0 -mx-4 sm:-mx-8 border-t bg-background/95 backdrop-blur px-4 sm:px-8 py-3 flex justify-end gap-3">
                <Button variant="outline" onClick={() => leave("/sales/products")}>
                    Cancel
                </Button>
                <Button onClick={handleSave} disabled={isSaving}>
                    {isSaving ? "Saving…" : (mode === "create" ? "Save item" : "Save changes")}
                </Button>
            </div>
        </div>
    )
}
