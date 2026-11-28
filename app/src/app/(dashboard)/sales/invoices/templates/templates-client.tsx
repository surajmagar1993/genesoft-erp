"use client"

import React, { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
    InvoiceTemplateId,
    updateTenantDefaultTemplate
} from "@/app/actions/sales/invoices"
import { INVOICE_TEMPLATES } from "@/components/invoices/templates/invoice-templates"
import { InvoiceTemplateRenderer } from "@/components/invoices/templates/invoice-template-renderer"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import {
    ArrowLeft,
    Palette,
    Check,
    Sparkles,
    Building2,
    Layout,
    Receipt,
    FileText,
    Eye
} from "lucide-react"
import { toast } from "sonner"
import type { InvoiceDesign } from "@/lib/invoice-design"
import { InvoiceDesignPanel } from "./invoice-design-panel"
import { buildSampleInvoice, type PreviewBusiness, type PreviewRegime } from "./sample-invoice"

interface TemplatesClientProps {
    defaultTemplate: InvoiceTemplateId
    business: PreviewBusiness
    regime: PreviewRegime
    initialDesign: InvoiceDesign
    canEdit: boolean
}

export function TemplatesClient({ defaultTemplate: initialDefault, initialDesign, canEdit, business, regime }: TemplatesClientProps) {
    const router = useRouter()
    const [currentDefault, setCurrentDefault] = useState<InvoiceTemplateId>(initialDefault)
    const [previewTemplate, setPreviewTemplate] = useState<InvoiceTemplateId>(initialDefault)
    const [isPending, startTransition] = useTransition()
    const [design, setDesign] = useState<InvoiceDesign>(initialDesign)

    const templateKeys = Object.keys(INVOICE_TEMPLATES) as InvoiceTemplateId[]

    const sampleInvoice = buildSampleInvoice(business, regime, design, previewTemplate)

    const handleSetDefault = (templateId: InvoiceTemplateId) => {
        startTransition(async () => {
            const res = await updateTenantDefaultTemplate(templateId)
            if (res.success) {
                setCurrentDefault(templateId)
                toast.success(`${INVOICE_TEMPLATES[templateId].name} is now your default invoice template`)
                router.refresh()
            } else {
                toast.error(res.error || "Failed to update default template")
            }
        })
    }

    const getIcon = (id: InvoiceTemplateId) => {
        switch (id) {
            case "CLASSIC":
                return <Building2 className="h-5 w-5" />
            case "MINIMALIST":
                return <Layout className="h-5 w-5" />
            case "COMPACT":
                return <Receipt className="h-5 w-5" />
            case "CREATIVE":
                return <Sparkles className="h-5 w-5" />
            case "MODERN":
            default:
                return <Palette className="h-5 w-5" />
        }
    }

    return (
        <div className="space-y-6 p-6 max-w-7xl mx-auto">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Link href="/sales/invoices">
                        <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Back">
                            <ArrowLeft className="h-4 w-4" />
                        </Button>
                    </Link>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
                                <Palette className="h-6 w-6 text-primary" /> Invoice Template Gallery
                            </h1>
                            <Badge variant="outline" className="text-xs">
                                5 Design Presets
                            </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mt-0.5">
                            Choose the design layout that best represents your brand across client invoices and PDF downloads.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <Link href="/sales/invoices/new">
                        <Button size="sm" className="h-9 text-xs">
                            <FileText className="mr-1.5 h-4 w-4" /> New Invoice
                        </Button>
                    </Link>
                </div>
            </div>

            {/* Template Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
                {templateKeys.map((key) => {
                    const meta = INVOICE_TEMPLATES[key]
                    const isDefault = currentDefault === key
                    const isSelected = previewTemplate === key

                    return (
                        <Card
                            key={key}
                            className={`cursor-pointer transition-all hover:shadow-md flex flex-col justify-between ${
                                isSelected
                                    ? "ring-2 ring-primary shadow-xs border-primary"
                                    : "border-border/60 hover:border-border"
                            }`}
                            onClick={() => setPreviewTemplate(key)}
                        >
                            <CardHeader className="p-4 pb-2">
                                <div className="flex items-center justify-between gap-1 mb-2">
                                    <div
                                        className="h-8 w-8 rounded-lg flex items-center justify-center text-white shadow-2xs"
                                        style={{ backgroundColor: meta.accentColor }}
                                    >
                                        {getIcon(key)}
                                    </div>
                                    <div className="flex flex-col items-end gap-1">
                                        {isDefault && (
                                            <Badge className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs h-4 px-1.5">
                                                Default
                                            </Badge>
                                        )}
                                        <Badge variant="outline" className="text-xs h-4 px-1 text-muted-foreground">
                                            {meta.badgeText}
                                        </Badge>
                                    </div>
                                </div>
                                <CardTitle className="text-sm font-bold text-foreground">
                                    {meta.name}
                                </CardTitle>
                                <CardDescription className="text-xs line-clamp-1 font-medium text-primary">
                                    {meta.category}
                                </CardDescription>
                            </CardHeader>

                            <CardContent className="p-4 pt-0 space-y-3">
                                <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                                    {meta.description}
                                </p>

                                <div className="pt-2 border-t border-border/40 space-y-1 text-xs text-muted-foreground">
                                    <p><strong>Recommended:</strong> {meta.recommendedFor}</p>
                                </div>

                                <div className="grid gap-1.5 pt-1">
                                    <Button
                                        variant={isSelected ? "default" : "outline"}
                                        size="sm"
                                        className="w-full text-xs h-7 gap-1"
                                        onClick={(e) => {
                                            e.stopPropagation()
                                            setPreviewTemplate(key)
                                        }}
                                    >
                                        <Eye className="h-3 w-3" />
                                        {isSelected ? "Viewing Preview" : "Preview"}
                                    </Button>
                                    {!isDefault && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            disabled={isPending}
                                            className="w-full h-7 px-2 text-xs hover:bg-primary/10 hover:text-primary"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                handleSetDefault(key)
                                            }}
                                            title="Use this layout for every invoice that has no layout of its own"
                                        >
                                            Set Default
                                        </Button>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    )
                })}
            </div>

            <InvoiceDesignPanel
                design={design}
                onChange={setDesign}
                templateColor={INVOICE_TEMPLATES[previewTemplate].accentColor}
                canEdit={canEdit}
            />

            {/* Live Interactive Preview Canvas */}
            <Card className="border shadow-xs overflow-hidden">
                <CardHeader className="p-4 border-b bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <div className="flex items-center gap-2">
                            <CardTitle className="text-base font-bold">
                                Live Preview: {INVOICE_TEMPLATES[previewTemplate].name}
                            </CardTitle>
                            {currentDefault === previewTemplate && (
                                <Badge className="bg-emerald-700 text-white text-xs">
                                    Active Default
                                </Badge>
                            )}
                        </div>
                        <CardDescription className="text-xs">
                            Sample invoice with your business details, tax setup and currency. Unsaved changes show here first.
                        </CardDescription>
                    </div>

                    <div className="flex items-center gap-2">
                        {currentDefault !== previewTemplate && (
                            <Button
                                size="sm"
                                disabled={isPending}
                                onClick={() => handleSetDefault(previewTemplate)}
                                className="h-8 text-xs gap-1.5"
                            >
                                <Check className="h-3.5 w-3.5" /> Make This Org Default
                            </Button>
                        )}
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => window.print()}
                            className="h-8 text-xs"
                        >
                            Test Print
                        </Button>
                    </div>
                </CardHeader>

                <CardContent className="p-6 bg-muted/40 overflow-y-auto max-h-[700px]" tabIndex={0} role="region" aria-label="Invoice preview">
                    <div className="max-w-4xl mx-auto">
                        <InvoiceTemplateRenderer
                            invoice={sampleInvoice}
                            templateId={previewTemplate}
                        />
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
