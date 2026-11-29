import React from "react"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import type { InvoiceDesign } from "@/lib/invoice-design"
import { amountInWords } from "@/lib/amount-words"
import { getInvoiceSummary } from "./template-common"
import { PLATFORM } from "@/lib/constants/platform"

/** Saved in Settings → bank details (the only settings an invoice carries) */
type BankDetails = { bank_name?: string; account_name?: string; account_number?: string; ifsc_code?: string; branch_name?: string }

/** Amount in words, bank details, notes, terms (for layouts without their own terms box) and the footer line, shared by every layout */
export function TemplateExtras({ invoice, show, footer, includeTerms = true }: {
    invoice: InvoiceDB
    show: InvoiceDesign["show"]
    footer: string
    includeTerms?: boolean
}) {
    const notes = show.notes ? invoice.notes?.trim() : ""
    const terms = includeTerms && show.terms ? invoice.terms_and_conditions?.trim() : ""
    const words = show.amountInWords ? amountInWords(getInvoiceSummary(invoice).gstSummary.grandTotal, invoice.currency_code) : ""
    const bank = (invoice.tenants?.settings?.bank_details ?? null) as BankDetails | null
    const bankRows: [string, string | undefined][] = show.bankDetails && bank?.bank_name && bank.account_number
        ? [
            ["Bank", bank.bank_name],
            ["Account name", bank.account_name],
            ["Account no.", bank.account_number],
            [invoice.tax_mode === "IN_GST" ? "IFSC" : "Bank code", bank.ifsc_code],
            ["Branch", bank.branch_name],
        ]
        : []
    if (!words && !bankRows.length && !notes && !terms && !footer) return null
    return (
        <div className="mt-6 space-y-3 text-[11px] text-slate-600">
            {words && (
                <p><span className="font-semibold text-slate-800">Amount in words: </span>{words}</p>
            )}
            {bankRows.length > 0 && (
                <div>
                    <p className="font-semibold text-[var(--inv-accent)] uppercase text-[10px] tracking-wider">Bank details for payment</p>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                        {bankRows.filter(([, v]) => v).map(([k, v]) => (
                            <React.Fragment key={k}>
                                <dt className="text-slate-500">{k}</dt>
                                <dd className="font-mono text-slate-800">{v}</dd>
                            </React.Fragment>
                        ))}
                    </dl>
                </div>
            )}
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

/** "Powered by [mark] Genesoft Infotech" at the foot of every invoice layout */
export function PoweredBy({ className = "" }: { className?: string }) {
    return (
        <p className={`flex items-center gap-1.5 text-[10px] text-slate-600 ${className}`}>
            <span className="uppercase tracking-wide">Powered by</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.png" alt="" aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="font-semibold text-slate-700">{PLATFORM.brandName}</span>
        </p>
    )
}
