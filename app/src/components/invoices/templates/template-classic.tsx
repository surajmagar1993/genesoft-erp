"use client"

import React, { useEffect, useState } from "react"
import QRCode from "qrcode"
import { AtSign, Globe, Phone, ReceiptText } from "lucide-react"
import type { TemplateProps } from "./template-common"
import {
    AR, fmtAmount, fmtDateIndia, fmtDateSaudi, fmtRate, standardInvoiceData, type StandardInvoiceData,
} from "@/lib/invoice-standard"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { PoweredBy } from "./template-extras"

/**
 * "Standard" layout (template id CLASSIC): the owner's India sample for every country,
 * and the bilingual Saudi sample for businesses in Saudi Arabia. Same data as the PDF (lib/invoice-standard.ts).
 */
export function TemplateClassic({ invoice }: TemplateProps) {
    const d = standardInvoiceData(invoice)
    return d.isSaudi ? <SaudiLayout invoice={invoice} d={d} /> : <IndiaLayout invoice={invoice} d={d} />
}

const B = "border-[#9a9a9a]"
const Label = ({ children }: { children: React.ReactNode }) => <p className="text-slate-600">{children}</p>

/* ───────────────────────────── India sample ───────────────────────────── */
function IndiaLayout({ invoice, d }: { invoice: InvoiceDB; d: StandardInvoiceData }) {
    const cur = d.currency
    const taxCols: { key: string; label: string; rate: (l: StandardInvoiceData["lines"][number]) => number; amt: (l: StandardInvoiceData["lines"][number]) => number }[] = d.isIndia
        ? d.isInter
            ? [{ key: "igst", label: "IGST", rate: (l) => l.igstRate, amt: (l) => l.igstAmount }]
            : [
                { key: "cgst", label: "CGST", rate: (l) => l.cgstRate, amt: (l) => l.cgstAmount },
                { key: "sgst", label: "SGST", rate: (l) => l.sgstRate, amt: (l) => l.sgstAmount },
            ]
        : [{ key: "tax", label: d.taxLabel, rate: (l) => l.taxRate, amt: (l) => l.taxAmount }]
    const showHsn = d.isIndia || d.lines.some((l) => l.hsn)

    return (
        // A white A4-like page with margins; the invoice is the bordered box inside it (as the India sample)
        <div className="mx-auto min-w-fit max-w-4xl bg-white px-5 pb-4 pt-8 font-sans text-[11px] leading-snug text-black sm:px-10 print:max-w-none print:p-0">
        <div className={`border ${B}`}>
            {/* Letterhead */}
            <div className={`flex items-end justify-between gap-4 border-b ${B} px-3 py-2`}>
                <div className="flex items-start gap-4">
                    {/* Its own shape (wide or square), top-aligned with the name; a fixed square box shrank wide logos into the middle */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {d.seller.logo && <img src={d.seller.logo} alt={d.seller.name} className="h-16 w-auto max-w-[180px] object-contain object-left" />}
                    <div>
                        <p className="text-[15px] font-bold">{d.seller.name}</p>
                        {d.seller.addressLines.map((l, i) => <p key={i}>{l}</p>)}
                        {d.seller.taxId && <p>{d.seller.taxIdLabel} {d.seller.taxId}</p>}
                        {d.seller.udyam && <><p>MSME/Udyam No</p><p>{d.seller.udyam}</p></>}
                    </div>
                </div>
                <p className="shrink-0 text-[28px] font-light text-[var(--inv-accent)]">{d.title}</p>
            </div>

            {/* Invoice details | Place of supply */}
            <div className={`grid grid-cols-2 border-b ${B}`}>
                <dl className={`grid grid-cols-[9rem_1fr] gap-y-0.5 border-r ${B} px-1.5 py-1`}>
                    <dt className="text-slate-700">{d.labels.number}</dt><dd className="font-bold">: {invoice.invoice_number}</dd>
                    <dt className="text-slate-700">{d.labels.date}</dt><dd className="font-bold">: {fmtDateIndia(invoice.invoice_date)}</dd>
                    {d.terms_label && <><dt className="text-slate-700">Terms</dt><dd className="font-bold">: {d.terms_label}</dd></>}
                    {invoice.valid_until && <><dt className="text-slate-700">{d.labels.due}</dt><dd className="font-bold">: {fmtDateIndia(invoice.valid_until)}</dd></>}
                    {invoice.reference && <><dt className="text-slate-700">{d.labels.ref}</dt><dd className="font-bold">: {invoice.reference}</dd></>}
                </dl>
                <dl className="grid grid-cols-[9rem_1fr] content-start gap-y-0.5 px-1.5 py-1">
                    {d.isIndia && d.placeOfSupply && <><dt className="text-slate-700">Place Of Supply</dt><dd className="font-bold">: {d.placeOfSupply}</dd></>}
                    {invoice.quotation_number && <><dt className="text-slate-700">Quotation#</dt><dd className="font-bold">: {invoice.quotation_number}</dd></>}
                </dl>
            </div>

            {/* Bill To | Ship To */}
            <div className={`grid grid-cols-2 border-b ${B} bg-[#f2f3f4] font-bold`}>
                <p className={`border-r ${B} px-1.5 py-1`}>Bill To</p>
                <p className="px-1.5 py-1">Ship To</p>
            </div>
            <div className={`grid grid-cols-2 border-b ${B}`}>
                <div className={`border-r ${B} px-1.5 py-1.5`}>
                    <p className="text-[12px] font-bold">{d.buyer.name}</p>
                    {d.buyer.addressLines.map((l, i) => <p key={i}>{l}</p>)}
                    {d.buyer.taxId && <p>{d.seller.taxIdLabel} {d.buyer.taxId}</p>}
                </div>
                <div className="px-1.5 py-1.5">
                    {d.buyer.shippingLines.map((l, i) => <p key={i}>{l}</p>)}
                </div>
            </div>

            {/* Items */}
            <table className="w-full border-collapse">
                <thead className="font-bold">
                    <tr className={`border-b ${B}`}>
                        <th rowSpan={2} className={`w-6 border-r ${B} px-1 align-bottom text-left`}>#</th>
                        <th rowSpan={2} className={`border-r ${B} px-1.5 align-bottom text-left`}>Item &amp; Description</th>
                        {showHsn && <th rowSpan={2} className={`w-16 border-r ${B} px-1 align-bottom text-left`}>{d.isIndia ? <>HSN<br />/SAC</> : "Code"}</th>}
                        <th rowSpan={2} className={`w-16 border-r ${B} px-1 align-bottom text-right`}>Qty</th>
                        <th rowSpan={2} className={`w-20 border-r ${B} px-1 align-bottom text-right`}>Rate</th>
                        {taxCols.map((c) => <th key={c.key} colSpan={2} className={`border-r ${B} px-1 py-1 text-center`}>{c.label}</th>)}
                        <th rowSpan={2} className="w-20 px-1 align-bottom text-right">Amount</th>
                    </tr>
                    <tr className={`border-b ${B}`}>
                        {taxCols.map((c) => (
                            <React.Fragment key={c.key}>
                                <th className={`w-12 border-r ${B} px-1 text-right`}>%</th>
                                <th className={`w-16 border-r ${B} px-1 text-right`}>Amt</th>
                            </React.Fragment>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {d.lines.map((l) => (
                        <tr key={l.n} className="align-top">
                            <td className={`border-r ${B} px-1 py-1`}>{l.n}</td>
                            <td className={`border-r ${B} px-1.5 py-1`}>
                                <p>{l.name}</p>
                                {l.description && <p className="whitespace-pre-line">{l.description}</p>}
                                {l.discountNote && <p>{l.discountNote}</p>}
                            </td>
                            {showHsn && <td className={`border-r ${B} px-1 py-1`}>{l.hsn}</td>}
                            <td className={`border-r ${B} px-1 py-1 text-right`}>{fmtAmount(l.qty, cur)}{l.unit && <><br />{l.unit}</>}</td>
                            <td className={`border-r ${B} px-1 py-1 text-right`}>{fmtAmount(l.rate, cur)}</td>
                            {taxCols.map((c) => (
                                <React.Fragment key={c.key}>
                                    <td className={`border-r ${B} px-1 py-1 text-right`}>{fmtRate(c.rate(l))}%</td>
                                    <td className={`border-r ${B} px-1 py-1 text-right`}>{fmtAmount(c.amt(l), cur)}</td>
                                </React.Fragment>
                            ))}
                            <td className="px-1 py-1 text-right">{fmtAmount(l.amount, cur)}</td>
                        </tr>
                    ))}
                    {d.lines.length === 0 && <tr><td colSpan={99} className="p-3 text-center text-slate-500">No items</td></tr>}
                </tbody>
            </table>

            {/* Words, notes, bank, terms | totals and signature */}
            <div className={`grid grid-cols-[1fr_22rem] border-t ${B}`}>
                <div className="space-y-4 px-2 py-2">
                    {d.words && <div><Label>Total In Words</Label><p className="font-bold italic">{d.words}</p></div>}
                    {(d.notes || d.declaration) && (
                        <div>
                            <Label>Notes</Label>
                            {d.notes && <p className="whitespace-pre-line">{d.notes}</p>}
                            {d.declaration && <><p>Declaration</p><p className="whitespace-pre-line">{d.declaration}</p></>}
                        </div>
                    )}
                    {d.bankLines.length > 0 && (
                        <div>
                            <Label>Payment Options</Label>
                            <div className="mt-1.5 font-bold">{d.bankLines.map((l, i) => <p key={i}>{l}</p>)}</div>
                        </div>
                    )}
                    {d.terms && <div><Label>Terms &amp; Conditions</Label><p className="whitespace-pre-line">{d.terms}</p></div>}
                </div>
                <div className={`border-l ${B}`}>
                    <dl className={`grid grid-cols-[1fr_7rem] gap-y-1 border-b ${B} px-2 py-1.5 text-right`}>
                        <dt>Sub Total</dt><dd>{fmtAmount(d.totals.subtotal, cur)}</dd>
                        {d.totals.discount > 0 && <><dt>Discount</dt><dd>(-) {fmtAmount(d.totals.discount, cur)}</dd></>}
                        {d.taxGroups.map((g) => <React.Fragment key={g.label}><dt>{g.label}</dt><dd>{fmtAmount(g.amount, cur)}</dd></React.Fragment>)}
                        <dt className="font-bold">Total</dt><dd className="font-bold">{fmtAmount(d.totals.total, cur)}</dd>
                        {d.totals.paid > 0 && <><dt>Payment Made</dt><dd className="text-red-700">(-) {fmtAmount(d.totals.paid, cur)}</dd></>}
                        {!d.isSalesDoc && <><dt className="text-[13px] font-bold">Balance Due</dt><dd className="text-[13px] font-bold">{fmtAmount(d.totals.balanceDue, cur)}</dd></>}
                    </dl>
                    {d.showSignature && (
                        <div className={`flex h-28 flex-col items-center justify-end border-b ${B} pb-1`}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {d.signatureUrl && <img src={d.signatureUrl} alt="Signature" className="mb-1 h-12 object-contain" />}
                            <p>Authorized Signature</p>
                        </div>
                    )}
                </div>
            </div>

            {/* HSN/SAC summary (India) */}
            {d.isIndia && d.show.taxSummary && d.hsnRows.length > 0 && (
                <div className={`border-t ${B}`}>
                    <p className="px-2 py-2">HSN/SAC Summary:</p>
                    <table className="w-full border-collapse text-[10px]">
                        <thead className="font-bold">
                            <tr className={`border-y ${B}`}>
                                <th rowSpan={2} className={`border-r ${B} px-1 text-left`}>HSN/SAC</th>
                                <th rowSpan={2} className={`border-r ${B} px-1 text-right`}>Taxable Amount</th>
                                {(d.isInter ? ["IGST"] : ["CGST", "SGST"]).map((t) => <th key={t} colSpan={2} className={`border-r ${B} px-1 py-1 text-center`}>{t}</th>)}
                                <th rowSpan={2} className="px-1 text-right">Total Tax<br />Amount</th>
                            </tr>
                            <tr className={`border-b ${B}`}>
                                {(d.isInter ? ["IGST"] : ["CGST", "SGST"]).map((t) => (
                                    <React.Fragment key={t}>
                                        <th className={`border-r ${B} px-1 text-right`}>Rate</th>
                                        <th className={`border-r ${B} px-1 text-right`}>Amount</th>
                                    </React.Fragment>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {d.hsnRows.map((h, i) => (
                                <tr key={i} className={`border-b ${B}`}>
                                    <td className={`border-r ${B} px-1 py-1`}>{h.hsn}</td>
                                    <td className={`border-r ${B} px-1 text-right`}>{fmtAmount(h.taxable, cur)}</td>
                                    {(d.isInter ? [[h.igstRate, h.igstAmount]] : [[h.cgstRate, h.cgstAmount], [h.sgstRate, h.sgstAmount]]).map(([r, a], j) => (
                                        <React.Fragment key={j}>
                                            <td className={`border-r ${B} px-1 text-right`}>{fmtRate(r)}%</td>
                                            <td className={`border-r ${B} px-1 text-right`}>{fmtAmount(a, cur)}</td>
                                        </React.Fragment>
                                    ))}
                                    <td className="px-1 text-right">{fmtAmount(h.totalTax, cur)}</td>
                                </tr>
                            ))}
                            <tr className="font-bold">
                                <td className={`border-r ${B} px-1 py-1`}>Total</td>
                                <td className={`border-r ${B} px-1 text-right`}>{fmtAmount(d.hsnRows.reduce((s, h) => s + h.taxable, 0), cur)}</td>
                                {(d.isInter ? ["igstAmount"] : ["cgstAmount", "sgstAmount"] as const).map((k) => (
                                    <td key={k} colSpan={2} className={`border-r ${B} px-1 text-right`}>{fmtAmount(d.hsnRows.reduce((s, h) => s + h[k as "igstAmount"], 0), cur)}</td>
                                ))}
                                <td className="px-1 text-right">{fmtAmount(d.hsnRows.reduce((s, h) => s + h.totalTax, 0), cur)}</td>
                            </tr>
                        </tbody>
                    </table>
                    <div className={`h-10 border-t ${B}`} />
                </div>
            )}
            {d.footer && <p className={`border-t ${B} px-2 py-1.5 text-center whitespace-pre-line text-slate-600`}>{d.footer}</p>}
        </div>
        <PoweredBy className="mt-3" />
        </div>
    )
}

/* ───────────────────────────── Saudi sample ───────────────────────────── */
const G = "border-[#c8c8c8]"
const Ar = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
    <span dir="rtl" lang="ar" className={className}>{children}</span>
)

function useQr(text: string | null) {
    const [src, setSrc] = useState<string | null>(null)
    useEffect(() => {
        let live = true
        if (text) void QRCode.toDataURL(text, { margin: 1, width: 240 }).then((u) => { if (live) setSrc(u) })
        return () => { live = false }
    }, [text])
    return text ? src : null
}

function Party({ title, titleAr, rows }: { title: string; titleAr: string; rows: [string, React.ReactNode, string][] }) {
    return (
    <table className={`w-full border-collapse border ${G}`}>
        <thead>
            <tr className="bg-[#dcdcdc] font-bold">
                <th className="px-1.5 py-1 text-left">{title}</th>
                <th />
                <th className="px-1.5 py-1 text-right"><Ar>{titleAr}</Ar></th>
            </tr>
        </thead>
        <tbody>
            {rows.map(([en, v, ar]) => (
                <tr key={en} className={`border-t ${G}`}>
                    <td className={`w-[30%] border-r ${G} px-1.5 py-1`}>{en}</td>
                    <td className={`border-r ${G} px-1.5 py-1 text-center`}>{v}</td>
                    <td className="w-[25%] px-1.5 py-1 text-right"><Ar>{ar}</Ar></td>
                </tr>
            ))}
        </tbody>
    </table>
)
}

function SaudiLayout({ invoice, d }: { invoice: InvoiceDB; d: StandardInvoiceData }) {
    const cur = d.currency
    const money = (n: number) => `${fmtAmount(n, cur)} ${cur}`
    const qr = useQr(d.zatcaTlv)
    const s = d.seller
    const b = d.buyer
    const sa = s.address
    const ba = b.address

    const partyRows = (p: { name: React.ReactNode; a: typeof sa; vat: string; cr?: string }) => [
        ["Name", p.name, AR.name],
        ["Building No", p.a.buildingNo, AR.buildingNo],
        ["Street Name", p.a.street, AR.street],
        ["District", p.a.district, AR.district],
        ["City", p.a.city, AR.city],
        ["Country", p.a.country, AR.country],
        ["Postal Code", p.a.postalCode || p.a.zip, AR.postalCode],
        ["Additional No", p.a.additionalNo, AR.additionalNo],
        ...(p.cr ? [["CR No", p.cr, AR.crNo]] : []),
        ["Vat Number", p.vat, AR.vatNumber],
    ] as [string, React.ReactNode, string][]


    const infoRows: [string, string, string][] = [
        [d.labels.numberSa, invoice.invoice_number, d.labels.numberAr],
        [d.labels.dateSa, fmtDateSaudi(invoice.invoice_date), d.labels.dateAr],
        ...(invoice.valid_until ? [[d.labels.dueSa, fmtDateSaudi(invoice.valid_until), d.labels.dueAr] as [string, string, string]] : []),
        [d.labels.refSa, invoice.reference || "", d.labels.refAr],
        ...(d.isQuote || d.isCreditNote ? [] : [["Quotation Number", invoice.quotation_number || "", AR.quotationNumber] as [string, string, string]]),
    ]

    return (
        <div className="mx-auto min-w-fit max-w-4xl bg-white px-6 py-6 font-sans text-[11px] leading-snug text-black print:max-w-none">
            {/* Header: English | logo | Arabic */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-4">
                <div>
                    <p className="font-bold">{s.name}</p>
                    {[sa.street, sa.district, sa.city, sa.country].filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <div className="flex justify-center">{s.logo && <img src={s.logo} alt={s.name} className="h-20 max-w-[160px] object-contain" />}</div>
                <div className="text-right">{s.nameAr && <p className="font-bold"><Ar>{s.nameAr}</Ar></p>}{s.addressArLines.map((l, i) => <p key={i}><Ar>{l}</Ar></p>)}</div>
            </div>
            <div className={`mt-1 grid grid-cols-2 border ${G}`}>
                <div className={`grid grid-cols-3 border-r ${G} px-1.5 py-0.5`}><span>CR No. :</span><span className="text-center">{s.crNumber}</span><Ar className="text-right">{AR.crNo}</Ar></div>
                <div className="grid grid-cols-3 px-1.5 py-0.5"><span>VAT No.:</span><span className="text-center">{s.taxId}</span><Ar className="text-right">{AR.vatNo}</Ar></div>
            </div>
            <p className={`mt-2 border ${G} bg-[#dcdcdc] py-1 text-center font-bold`}>
                {d.title.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase())}{d.titleAr && <> / <Ar>{d.titleAr}</Ar></>}
            </p>

            {/* Invoice details + QR */}
            <div className="mt-6 grid grid-cols-[1fr_9rem] items-start gap-6">
                <table className={`w-full border-collapse border ${G}`}>
                    <tbody>
                        {infoRows.map(([en, v, ar]) => (
                            <tr key={en} className={`border-t ${G}`}>
                                <td className={`w-[28%] border-r ${G} px-1.5 py-1 font-bold`}>{en}</td>
                                <td className={`border-r ${G} px-1.5 py-1 text-center`}>{v}</td>
                                <td className="w-[28%] px-1.5 py-1 text-right"><Ar>{ar}</Ar></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {qr ? <img src={qr} alt="ZATCA QR code" className="h-32 w-32" /> : <span />}
            </div>

            {/* Seller | Buyer */}
            <div className="mt-5 grid grid-cols-2 items-start gap-4">
                <Party title="Seller" titleAr={AR.seller} rows={partyRows({ name: <>{s.name}{s.nameAr && <><br /><Ar>{s.nameAr}</Ar></>}</>, a: sa, vat: s.taxId })} />
                <Party title="Buyer" titleAr={AR.buyer} rows={partyRows({ name: b.name, a: ba, vat: b.taxId, cr: b.crNumber })} />
            </div>

            {/* Items */}
            <table className={`mt-3 w-full border-collapse border ${G}`}>
                <thead>
                    <tr className="bg-[#dcdcdc] font-bold">
                        <th colSpan={4} className="px-1.5 py-0.5 text-left">Description</th>
                        <th colSpan={4} className="px-1.5 py-0.5 text-right"><Ar>{AR.description}</Ar></th>
                    </tr>
                    <tr className={`border-t ${G} bg-[#f0f0f0] align-top font-normal`}>
                        {[
                            ["Nature of goods or services", AR.goods],
                            ["Unit Price", AR.unitPrice],
                            ["Quantity", AR.quantity],
                            ["UoM", AR.uom],
                            ["Taxable Amount", AR.taxable],
                            ["Tax Rate", AR.taxRate],
                            ["Tax Amount", AR.taxAmount],
                            ["Item Subtotal (Including VAT)", AR.itemSubtotal],
                        ].map(([en, ar]) => (
                            <th key={en} className={`border-r ${G} px-1 py-1 text-center font-normal`}>{en}<br /><Ar>{ar}</Ar></th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {d.lines.map((l) => (
                        <tr key={l.n} className={`border-t ${G} align-top`}>
                            <td className={`border-r ${G} px-1.5 py-1.5`}>{l.name}{l.description && <p className="whitespace-pre-line">{l.description}</p>}{l.discountNote && <p>{l.discountNote}</p>}{l.discountNoteAr && <p><Ar>{l.discountNoteAr}</Ar></p>}</td>
                            <td className={`border-r ${G} px-1 py-1.5 text-right`}>{money(l.rate)}</td>
                            <td className={`border-r ${G} px-1 py-1.5 text-right`}>{fmtAmount(l.qty, cur)}</td>
                            <td className={`border-r ${G} px-1 py-1.5 text-right`}>{l.unit}</td>
                            <td className={`border-r ${G} px-1 py-1.5 text-right`}>{money(l.taxable)}</td>
                            <td className={`border-r ${G} px-1 py-1.5 text-right`}>{fmtAmount(l.taxRate, cur)} %</td>
                            <td className={`border-r ${G} px-1 py-1.5 text-right`}>{money(l.taxAmount)}</td>
                            <td className="px-1 py-1.5 text-right">{money(l.totalWithTax)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {/* Totals */}
            <table className={`mt-3 w-full border-collapse border ${G}`}>
                <thead>
                    <tr className="bg-[#dcdcdc] font-bold">
                        <th className="px-1.5 py-1 text-left">Total Amounts</th>
                        <th colSpan={2} className="px-1.5 py-1 text-right"><Ar>{AR.totalAmounts} ( {AR.riyal} {cur} )</Ar></th>
                    </tr>
                </thead>
                <tbody>
                    {[
                        ["Total (Excluding VAT)", AR.totalExVat, d.totals.subtotal],
                        ["Discount", AR.discount, d.totals.discount],
                        ["Total VAT", AR.totalVat, d.totals.taxTotal],
                        [d.labels.totalSa, d.labels.totalAr, d.totals.total],
                    ].map(([en, ar, v]) => (
                        <tr key={en as string} className={`border-t ${G}`}>
                            <td className={`w-[32%] border-r ${G} px-1.5 py-1 font-bold`}>{en}</td>
                            <td className={`border-r ${G} px-1.5 py-1 text-right`}><Ar>{ar}</Ar></td>
                            <td className="w-[16%] px-1.5 py-1 text-right">{money(v as number)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {d.words && (
                <div className={`mt-4 grid grid-cols-[18rem_1fr] border ${G}`}>
                    <p className={`border-r ${G} bg-[#dcdcdc] px-1.5 py-1 font-bold`}>AMOUNT INVOICED/<Ar>{AR.amountInvoiced}</Ar></p>
                    <p className="px-1.5 py-1">{d.words}</p>
                </div>
            )}
            {d.bankOneLine && (
                <div className={`mt-3 grid grid-cols-[18rem_1fr] border ${G}`}>
                    <p className={`border-r ${G} bg-[#dcdcdc] px-1.5 py-1 font-bold`}>BANK NAME/<Ar>{AR.bankName}</Ar></p>
                    <p className="px-1.5 py-1">{d.bankOneLine}</p>
                </div>
            )}
            {(d.notes || d.terms) && (
                <div className="mt-3 space-y-1">
                    {d.notes && <p className="whitespace-pre-line"><span className="font-bold">Notes: </span>{d.notes}</p>}
                    {d.terms && <p className="whitespace-pre-line"><span className="font-bold">Terms &amp; Conditions: </span>{d.terms}</p>}
                </div>
            )}

            {/* Footer: contact line */}
            <div className="mt-8 border-t border-black pt-1.5">
                <p className="flex flex-wrap justify-end gap-x-4 gap-y-1">
                    {s.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" aria-hidden="true" />{s.phone}</span>}
                    {s.email && <span className="inline-flex items-center gap-1"><AtSign className="h-3 w-3" aria-hidden="true" />{s.email}</span>}
                    {s.website && <span className="inline-flex items-center gap-1"><Globe className="h-3 w-3" aria-hidden="true" />{s.website}</span>}
                    {s.taxId && <span className="inline-flex items-center gap-1"><ReceiptText className="h-3 w-3" aria-hidden="true" />VAT Number: {s.taxId}</span>}
                </p>
                {d.footer && <p className="mt-1 border-t border-slate-300 pt-1 text-center whitespace-pre-line text-slate-600">{d.footer}</p>}
            </div>
            <PoweredBy className="mt-6" />
        </div>
    )
}
