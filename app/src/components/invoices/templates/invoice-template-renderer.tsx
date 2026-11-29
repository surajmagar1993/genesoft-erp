"use client"

import React from "react"
import { InvoiceDB, InvoiceTemplateId } from "@/app/actions/sales/invoices"
import { TemplateModern } from "./template-modern"
import { TemplateClassic } from "./template-classic"
import { TemplateMinimalist } from "./template-minimalist"
import { TemplateCompact } from "./template-compact"
import { TemplateCreative } from "./template-creative"
import { INVOICE_TEMPLATES } from "./invoice-templates"
import { accentShades } from "@/lib/invoice-design"

interface InvoiceTemplateRendererProps {
    invoice: InvoiceDB
    templateId?: InvoiceTemplateId
    className?: string
}

export function InvoiceTemplateRenderer({
    invoice,
    templateId,
    className = ""
}: InvoiceTemplateRendererProps) {
    const selectedTemplate: InvoiceTemplateId = templateId || invoice.template_id || "CLASSIC"

    const renderTemplate = () => {
        switch (selectedTemplate) {
            case "CLASSIC":
                return <TemplateClassic invoice={invoice} />
            case "MINIMALIST":
                return <TemplateMinimalist invoice={invoice} />
            case "COMPACT":
                return <TemplateCompact invoice={invoice} />
            case "CREATIVE":
                return <TemplateCreative invoice={invoice} />
            case "MODERN":
            default:
                return <TemplateModern invoice={invoice} />
        }
    }

    // The templates colour their accents with these variables (the business's colour or the template's own)
    const shades = accentShades(invoice.design?.accentColor || INVOICE_TEMPLATES[selectedTemplate]?.accentColor || INVOICE_TEMPLATES.CLASSIC.accentColor)
    const style = {
        "--inv-accent": shades.accent,
        "--inv-accent-soft": shades.soft,
        "--inv-accent-tint": shades.tint,
        "--inv-accent-dark": shades.dark,
    } as React.CSSProperties

    return (
        <div className={`invoice-template-container ${className}`} style={style}>
            {renderTemplate()}
        </div>
    )
}
