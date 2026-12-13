"use client"

import { lineNetAmount } from "@/lib/gst-engine"
import React from "react"
import { PoweredBy, TemplateExtras } from "./template-extras"
import { TemplateProps, formatCurrency, formatDate, getInvoiceSummary } from "./template-common"

export function TemplateCompact({ invoice }: TemplateProps) {
    const {
        items,
        gstSummary,
        companyName,
        companyLogo,
        companyGstin,
        companyAddress,
        companyPhone,
        isInterState,
        isSingle,
        taxLabel,
        taxIdLabel,
        docTitle: summaryDocTitle,
        show, footer,
    } = getInvoiceSummary(invoice)

    return (
        <div className="bg-white text-slate-900 font-mono text-xs p-6 max-w-md mx-auto border-2 border-dashed border-slate-300 rounded shadow-xs print:border-0 print:shadow-none print:p-0 print:max-w-none">
            {/* Top Store Header */}
            <div className="text-center pb-3 border-b-2 border-dashed border-slate-300 space-y-0.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {companyLogo && <img src={companyLogo} alt={companyName} className="mb-1.5 h-10 max-w-[160px] object-contain" />}
                <h1 className="text-base font-bold uppercase tracking-wider text-slate-900">{companyName}</h1>
                <p className="text-[10px] text-slate-600">{companyAddress}</p>
                {companyPhone && <p className="text-[10px] text-slate-600">TEL: {companyPhone}</p>}
                {companyGstin && <p className="text-[10px] text-slate-800 font-bold">{taxIdLabel}: {companyGstin}</p>}
                <div className="pt-1">
                    <span className="inline-block border border-[var(--inv-accent)] px-2 py-0.5 text-[10px] font-bold uppercase">
                        {invoice.type === "PROFORMA" ? "PROFORMA SLIP" : summaryDocTitle}
                    </span>
                </div>
            </div>

            {/* Slip Metadata */}
            <div className="py-2.5 border-b border-dashed border-slate-200 text-[11px] space-y-0.5">
                <div className="flex justify-between">
                    <span>INVOICE #:</span>
                    <span className="font-bold">{invoice.invoice_number}</span>
                </div>
                <div className="flex justify-between">
                    <span>DATE:</span>
                    <span>{formatDate(invoice.invoice_date, invoice.locale)}</span>
                </div>
                <div className="flex justify-between">
                    <span>CUSTOMER:</span>
                    <span className="truncate max-w-[180px] font-medium">{invoice.customer_name}</span>
                </div>
                {invoice.customer_gstin && (
                    <div className="flex justify-between">
                        <span>CUST {taxIdLabel}:</span>
                        <span>{invoice.customer_gstin}</span>
                    </div>
                )}
                <div className="flex justify-between">
                    <span>STATUS:</span>
                    <span className="font-bold">{invoice.status}</span>
                </div>
            </div>

            {/* Line Items List */}
            <div className="py-3 border-b-2 border-dashed border-slate-300 space-y-2">
                <div className="flex justify-between text-[10px] font-bold text-slate-500 uppercase border-b pb-1">
                    <span>ITEM / DESCRIPTION</span>
                    <span>TOTAL</span>
                </div>

                {items.length === 0 ? (
                    <p className="text-center py-2 text-slate-500">No items on slip</p>
                ) : (
                    items.map((li, idx) => {
                        const rowTotal = lineNetAmount(li.qty, li.unit_price, li.discount, li.discount_type) // after the line's own discount
                        return (
                            <div key={li.id || idx} className="space-y-0.5">
                                <div className="flex justify-between font-semibold text-slate-900">
                                    <span className="truncate max-w-[200px]">{idx + 1}. {li.product_name}</span>
                                    <span>{formatCurrency(rowTotal, invoice.currency_code)}</span>
                                </div>
                                {li.description && <p className="text-[10px] text-slate-500 whitespace-pre-line break-words">{li.description}</p>}
                                <div className="flex justify-between text-[10px] text-slate-500">
                                    <span>
                                        {li.qty} x {formatCurrency(li.unit_price, invoice.currency_code)}
                                        {li.hsn_sac && (isSingle ? ` [Code: ${li.hsn_sac}]` : ` [HSN:${li.hsn_sac}]`)}
                                    </span>
                                    <span>{taxLabel} {li.is_exempt ? "0%" : `${li.cgst_percent + li.sgst_percent + li.igst_percent + (li.vat_percent || 0) || li.tax_percent}%`}</span>
                                </div>
                            </div>
                        )
                    })
                )}
            </div>

            {/* Financial Summary */}
            <div className="py-3 border-b-2 border-dashed border-slate-300 space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                    <span>SUBTOTAL:</span>
                    <span>{formatCurrency(gstSummary.subtotal, invoice.currency_code)}</span>
                </div>

                {gstSummary.discountAmount > 0 && (
                    <div className="flex justify-between text-slate-600">
                        <span>DISCOUNT:</span>
                        <span>- {formatCurrency(gstSummary.discountAmount, invoice.currency_code)}</span>
                    </div>
                )}

                {isSingle ? (
                        <div className="flex justify-between">
                            <span>{taxLabel}</span>
                            <span className="font-mono">{formatCurrency(gstSummary.vatTotal, invoice.currency_code)}</span>
                        </div>
                    ) : !isInterState  ? (
                    <>
                        <div className="flex justify-between text-slate-600">
                            <span>CGST:</span>
                            <span>{formatCurrency(gstSummary.cgstTotal, invoice.currency_code)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                            <span>SGST:</span>
                            <span>{formatCurrency(gstSummary.sgstTotal, invoice.currency_code)}</span>
                        </div>
                    </>
                ) : (
                    <div className="flex justify-between text-slate-600">
                        <span>IGST:</span>
                        <span>{formatCurrency(gstSummary.igstTotal, invoice.currency_code)}</span>
                    </div>
                )}

                <div className="flex justify-between text-sm font-bold text-[var(--inv-accent)] pt-2 border-t border-slate-400">
                    <span>TOTAL PAYABLE:</span>
                    <span>{formatCurrency(gstSummary.grandTotal, invoice.currency_code)}</span>
                </div>
            </div>

            {/* Slip Footer / Barcode simulation */}
            <div className="pt-4 text-center space-y-2 text-[10px] text-slate-500">
                <div className="font-mono text-center tracking-widest text-xs py-1 border border-slate-300 rounded bg-slate-50">
                    * {invoice.invoice_number} *
                </div>
                {!footer && <p>THANK YOU FOR YOUR PATRONAGE</p>}
                {show.declaration && invoice.declaration && <p className="text-[9px]">{invoice.declaration}</p>}
                {show.signature && invoice.signatory_name && (
                    <p className="pt-1 text-[9px] text-slate-500">Cashier: {invoice.signatory_name}</p>
                )}
            </div>
            <TemplateExtras invoice={invoice} show={show} footer={footer} />
            <PoweredBy className="mt-4" />
        </div>
    )
}
