import React from "react"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import type { InvoiceDesign } from "@/lib/invoice-design"

/** Notes, terms (for layouts without their own terms box) and the business's footer line, shared by every layout */
export function TemplateExtras({ invoice, show, footer, includeTerms = true }: {
    invoice: InvoiceDB
    show: InvoiceDesign["show"]
    footer: string
    includeTerms?: boolean
}) {
    const notes = show.notes ? invoice.notes?.trim() : ""
    const terms = includeTerms && show.terms ? invoice.terms_and_conditions?.trim() : ""
    if (!notes && !terms && !footer) return null
    return (
        <div className="mt-6 space-y-3 text-[11px] text-slate-600">
            {notes && (
                <div>
                    <p className="font-semibold text-[var(--inv-accent)] uppercase text-[10px] tracking-wider">Notes</p>
                    <p className="whitespace-pre-line leading-relaxed">{notes}</p>
                </div>
            )}
            {terms && (
                <div>
                    <p className="font-semibold text-[var(--inv-accent)] uppercase text-[10px] tracking-wider">Terms &amp; Conditions</p>
                    <p className="whitespace-pre-line leading-relaxed">{terms}</p>
                </div>
            )}
            {footer && (
                <p className="pt-3 border-t border-[var(--inv-accent-soft)] text-center text-[10px] text-slate-500 whitespace-pre-line">{footer}</p>
            )}
        </div>
    )
}
