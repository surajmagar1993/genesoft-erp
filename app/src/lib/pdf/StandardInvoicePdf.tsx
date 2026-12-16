/**
 * Standard invoice PDF (template id CLASSIC): the owner's India sample, and the bilingual
 * Saudi sample for businesses in Saudi Arabia. Same data as the screen (lib/invoice-standard.ts).
 */
import React from "react"
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import type { Style } from "@react-pdf/stylesheet"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { isOwnStorageUrl } from "@/lib/storage"
import { AR, fmtAmount, fmtDateIndia, fmtDateSaudi, fmtRate, standardInvoiceData, type StandardInvoiceData, type StandardLine } from "@/lib/invoice-standard"
import { PDF_FONT, registerPdfFonts } from "./fonts"
import { PdfContinuation, PdfPoweredBy } from "./powered-by"

const LINE = "#9a9a9a"
const GRID = "#c8c8c8"
const BAND = "#f2f3f4"
const HEAD = "#dcdcdc"

const s = StyleSheet.create({
    // Line height on the body (with its font size, which it is worked out from), not the page: react-pdf
    // drops the page number (a render Text) whenever a line height reaches it
    page: { fontFamily: PDF_FONT, fontSize: 8, color: "#000", padding: 28, paddingBottom: 36 },
    body: { fontSize: 8, lineHeight: 1.35 },
    bold: { fontWeight: "bold" },
    row: { flexDirection: "row" },
    muted: { color: "#444" },
    right: { textAlign: "right" },
    center: { textAlign: "center" },
})

/** Only our own stored logo (or an embedded PNG/JPEG): the renderer fetches whatever address it gets */
/** The title in the "continued" line: the business's own title as written ("GST Invoice"), else "TAX INVOICE" → "Tax Invoice" */
function continuedTitle(title: string, own: string | null | undefined): string {
    if (own && own.toUpperCase() === title) return own
    return title.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase())
}

function safeImage(src: string | null | undefined, bucket: "tenant-logos"): string | null {
    if (!src) return null
    return /^data:image\/(png|jpe?g);base64,/.test(src) || isOwnStorageUrl(src, bucket) ? src : null
}

export function StandardInvoicePdf({ invoice, zatcaQrDataUrl }: { invoice: InvoiceDB; zatcaQrDataUrl?: string | null }) {
    registerPdfFonts()
    const d = standardInvoiceData(invoice)
    const logo = safeImage(d.seller.logo, "tenant-logos")
    return (
        <Document title={`${d.title} ${invoice.invoice_number}`} author={d.seller.name}>
            <Page size="A4" style={s.page}>
                <PdfContinuation seller={d.seller.name} title={continuedTitle(d.title, invoice.invoice_title)} number={invoice.invoice_number} />
                <View style={s.body}>
                    {d.isSaudi
                        ? <SaudiPdf invoice={invoice} d={d} logo={logo} qr={zatcaQrDataUrl ?? null} />
                        : <IndiaPdf invoice={invoice} d={d} logo={logo} />}
                </View>
                <PdfPoweredBy />
            </Page>
        </Document>
    )
}

/* ───────────────────────────── India sample ───────────────────────────── */
// About a third of a page of notes and terms: below it the totals block moves whole to the next page
const KEEP_TOGETHER_CHARS = 1200

type Col = { w: string; label: string; sub?: string; align?: "left" | "right" | "center"; cell: (l: StandardLine) => string }

function IndiaPdf({ invoice, d, logo }: { invoice: InvoiceDB; d: StandardInvoiceData; logo: string | null }) {
    const cur = d.currency
    const b = { borderColor: LINE }
    const hasHsn = d.isIndia || d.lines.some((l) => l.hsn)
    const tax: { label: string; rate: (l: StandardLine) => number; amt: (l: StandardLine) => number }[] = d.isIndia
        ? d.isInter
            ? [{ label: "IGST", rate: (l) => l.igstRate, amt: (l) => l.igstAmount }]
            : [{ label: "CGST", rate: (l) => l.cgstRate, amt: (l) => l.cgstAmount }, { label: "SGST", rate: (l) => l.sgstRate, amt: (l) => l.sgstAmount }]
        : [{ label: d.taxLabel, rate: (l) => l.taxRate, amt: (l) => l.taxAmount }]
    const two = tax.length === 2
    const itemW = (two ? 26 : 32) + (hasHsn ? 0 : two ? 9 : 10)
    const cols: Col[] = [
        { w: "4%", label: "#", cell: (l) => String(l.n) },
        { w: `${itemW}%`, label: "Item & Description", cell: () => "" },
        ...(hasHsn ? [{ w: two ? "9%" : "10%", label: d.isIndia ? "HSN\n/SAC" : "Code", cell: (l: StandardLine) => l.hsn }] : []),
        { w: two ? "8%" : "9%", label: "Qty", align: "right", cell: (l) => `${fmtAmount(l.qty, cur)}${l.unit ? `\n${l.unit}` : ""}` },
        { w: two ? "10%" : "11%", label: "Rate", align: "right", cell: (l) => fmtAmount(l.rate, cur) },
        ...tax.flatMap((t) => [
            { w: two ? "6%" : "8%", label: t.label, sub: "%", align: "right" as const, cell: (l: StandardLine) => `${fmtRate(t.rate(l))}%` },
            { w: two ? "9%" : "12%", label: "", sub: "Amt", align: "right" as const, cell: (l: StandardLine) => fmtAmount(t.amt(l), cur) },
        ]),
        { w: two ? "13%" : "14%", label: "Amount", align: "right", cell: (l) => fmtAmount(l.amount, cur) },
    ]
    const cellStyle = (c: Col, last: boolean): Style => ({ width: c.w, padding: 3, borderRightWidth: last ? 0 : 0.6, ...b, textAlign: c.align ?? "left" })

    return (
        <View style={{ borderWidth: 0.8, ...b }}>
            {/* Letterhead */}
            <View style={[s.row, { borderBottomWidth: 0.8, ...b, padding: 6, alignItems: "flex-end", justifyContent: "space-between" }]}>
                <View style={[s.row, { alignItems: "flex-start" }]}>
                    {/* eslint-disable-next-line jsx-a11y/alt-text */}
                    {logo && <Image src={logo} style={{ height: 48, maxWidth: 140, objectFit: "contain", marginRight: 10 }} />}
                    <View>
                        <Text style={[s.bold, { fontSize: 11.5, lineHeight: 1.2, marginBottom: 1 }]}>{d.seller.name}</Text>
                        {d.seller.addressLines.map((l, i) => <Text key={i}>{l}</Text>)}
                        {d.seller.taxId ? <Text>{d.seller.taxIdLabel} {d.seller.taxId}</Text> : null}
                        {d.seller.udyam ? <><Text>MSME/Udyam No</Text><Text>{d.seller.udyam}</Text></> : null}
                    </View>
                </View>
                <Text style={{ fontSize: 22, lineHeight: 1.1, color: invoice.design?.accentColor || "#333333" }}>{d.title}</Text>
            </View>

            {/* Invoice details | place of supply */}
            <View style={[s.row, { borderBottomWidth: 0.8, ...b }]}>
                <View style={{ width: "50%", borderRightWidth: 0.8, ...b, padding: 4 }}>
                    <KV k={d.labels.number} v={invoice.invoice_number} />
                    <KV k={d.labels.date} v={fmtDateIndia(invoice.invoice_date)} />
                    {d.terms_label ? <KV k="Terms" v={d.terms_label} /> : null}
                    {invoice.valid_until ? <KV k={d.labels.due} v={fmtDateIndia(invoice.valid_until)} /> : null}
                    {invoice.reference ? <KV k={d.labels.ref} v={invoice.reference} /> : null}
                </View>
                <View style={{ width: "50%", padding: 4 }}>
                    {d.isIndia && d.placeOfSupply ? <KV k="Place Of Supply" v={d.placeOfSupply} /> : null}
                    {invoice.quotation_number ? <KV k="Quotation#" v={invoice.quotation_number} /> : null}
                </View>
            </View>

            {/* Bill To | Ship To */}
            <View style={[s.row, s.bold, { backgroundColor: BAND, borderBottomWidth: 0.8, ...b }]}>
                <Text style={{ width: "50%", padding: 4, borderRightWidth: 0.8, ...b }}>Bill To</Text>
                <Text style={{ width: "50%", padding: 4 }}>Ship To</Text>
            </View>
            <View style={[s.row, { borderBottomWidth: 0.8, ...b }]}>
                <View style={{ width: "50%", padding: 4, borderRightWidth: 0.8, ...b }}>
                    <Text style={[s.bold, { fontSize: 9 }]}>{d.buyer.name}</Text>
                    {d.buyer.addressLines.map((l, i) => <Text key={i}>{l}</Text>)}
                    {d.buyer.taxId ? <Text>{d.seller.taxIdLabel} {d.buyer.taxId}</Text> : null}
                </View>
                <View style={{ width: "50%", padding: 4 }}>
                    {d.buyer.shippingLines.map((l, i) => <Text key={i}>{l}</Text>)}
                </View>
            </View>

            {/* Items: header (tax groups over % / Amt), repeated on each page the table runs onto */}
            <View>
            <View fixed style={[s.row, s.bold, { borderBottomWidth: 0.8, ...b }]}>
                {cols.map((c, i) => {
                    const last = i === cols.length - 1
                    if (c.sub === "%") {
                        const next = cols[i + 1]
                        return (
                            <View key={i} style={{ width: `${parseFloat(c.w) + parseFloat(next.w)}%`, borderRightWidth: 0.6, ...b }}>
                                <Text style={[s.center, { padding: 3, borderBottomWidth: 0.6, ...b }]}>{c.label}</Text>
                                <View style={s.row}>
                                    <Text style={{ width: `${(parseFloat(c.w) / (parseFloat(c.w) + parseFloat(next.w))) * 100}%`, padding: 3, textAlign: "right", borderRightWidth: 0.6, ...b }}>%</Text>
                                    <Text style={{ flexGrow: 1, padding: 3, textAlign: "right" }}>Amt</Text>
                                </View>
                            </View>
                        )
                    }
                    if (c.sub === "Amt") return null
                    return <Text key={i} style={[cellStyle(c, last), { alignSelf: "stretch", paddingTop: 14 }]}>{c.label}</Text>
                })}
            </View>
            {d.lines.map((l) => (
                <View key={l.n} style={s.row} wrap={false}>
                    {cols.map((c, i) => (
                        <View key={i} style={cellStyle(c, i === cols.length - 1)}>
                            {c.label === "Item & Description"
                                ? <><Text>{l.name}</Text>{l.description ? <Text>{l.description}</Text> : null}{l.discountNote ? <Text>{l.discountNote}</Text> : null}</>
                                : <Text>{c.cell(l)}</Text>}
                        </View>
                    ))}
                </View>
            ))}
            </View>

            {/* Words, notes, bank, terms | totals, signature: kept together on one page, unless long
                notes or terms would leave a mostly empty page (then it flows as before) */}
            <View style={[s.row, { borderTopWidth: 0.8, ...b }]} wrap={(d.notes?.length ?? 0) + (d.terms?.length ?? 0) > KEEP_TOGETHER_CHARS}>
                <View style={{ width: "58%", padding: 6 }}>
                    {d.words ? <Block label="Total In Words"><Text style={{ fontWeight: "bold", fontStyle: "italic" }}>{d.words}</Text></Block> : null}
                    {d.notes || d.declaration ? (
                        <Block label="Notes">
                            {d.notes ? <Text>{d.notes}</Text> : null}
                            {d.declaration ? <><Text>Declaration</Text><Text>{d.declaration}</Text></> : null}
                        </Block>
                    ) : null}
                    {d.bankLines.length ? <Block label="Payment Options"><View style={{ marginTop: 4 }}>{d.bankLines.map((l, i) => <Text key={i} style={s.bold}>{l}</Text>)}</View></Block> : null}
                    {d.terms ? <Block label="Terms & Conditions"><Text>{d.terms}</Text></Block> : null}
                </View>
                <View style={{ width: "42%", borderLeftWidth: 0.8, ...b }}>
                    <View style={{ padding: 6, borderBottomWidth: 0.8, ...b }}>
                        <Tot k="Sub Total" v={fmtAmount(d.totals.subtotal, cur)} />
                        {d.totals.discount > 0 ? <Tot k="Discount" v={`(-) ${fmtAmount(d.totals.discount, cur)}`} /> : null}
                        {d.taxGroups.map((g) => <Tot key={g.label} k={g.label} v={fmtAmount(g.amount, cur)} />)}
                        <Tot k="Total" v={fmtAmount(d.totals.total, cur)} bold />
                        {d.totals.paid > 0 ? <Tot k="Payment Made" v={`(-) ${fmtAmount(d.totals.paid, cur)}`} /> : null}
                        {!d.isSalesDoc ? <Tot k="Balance Due" v={fmtAmount(d.totals.balanceDue, cur)} bold big /> : null}
                    </View>
                    {d.showSignature ? (
                        <View style={{ height: 80, justifyContent: "flex-end", alignItems: "center", paddingBottom: 3, borderBottomWidth: 0.8, ...b }}>
                            <Text>Authorized Signature</Text>
                        </View>
                    ) : null}
                </View>
            </View>

            {/* HSN/SAC summary */}
            {d.isIndia && d.show.taxSummary && d.hsnRows.length > 0 ? (
                <View style={{ borderTopWidth: 0.8, ...b }} wrap={false}>
                    <Text style={{ padding: 6 }}>HSN/SAC Summary:</Text>
                    <HsnTable d={d} />
                    <View style={{ height: 28, borderTopWidth: 0.8, ...b }} />
                </View>
            ) : null}
            {d.footer ? <Text style={[s.center, s.muted, { padding: 5, borderTopWidth: 0.8, ...b }]}>{d.footer}</Text> : null}
        </View>
    )
}

function KV({ k, v }: { k: string; v: string }) {
    return (
        <View style={[s.row, { marginBottom: 1.5 }]}>
            <Text style={[s.muted, { width: "45%" }]}>{k}</Text>
            <Text style={s.bold}>: {v}</Text>
        </View>
    )
}

function Block({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <View style={{ marginBottom: 10 }}>
            <Text style={[s.muted, { marginBottom: 1 }]}>{label}</Text>
            {children}
        </View>
    )
}

function Tot({ k, v, bold, big }: { k: string; v: string; bold?: boolean; big?: boolean }) {
    const st: Style = { fontWeight: bold ? "bold" : "normal", fontSize: big ? 10 : 8 }
    return (
        <View style={[s.row, { marginBottom: 3 }]}>
            <Text style={[st, { width: "62%", textAlign: "right" }]}>{k}</Text>
            <Text style={[st, { width: "38%", textAlign: "right" }]}>{v}</Text>
        </View>
    )
}

function HsnTable({ d }: { d: StandardInvoiceData }) {
    const cur = d.currency
    const b = { borderColor: LINE }
    const taxes = d.isInter ? (["IGST"] as const) : (["CGST", "SGST"] as const)
    const w = d.isInter ? { code: "14%", taxable: "30%", rate: "14%", amt: "20%", total: "22%" } : { code: "12%", taxable: "28%", rate: "9%", amt: "12%", total: "18%" }
    const cell = (width: string, last = false): Style => ({ width, padding: 3, borderRightWidth: last ? 0 : 0.6, ...b, textAlign: "right" })
    const pick = (h: StandardInvoiceData["hsnRows"][number], t: string) => (t === "IGST" ? [h.igstRate, h.igstAmount] : t === "CGST" ? [h.cgstRate, h.cgstAmount] : [h.sgstRate, h.sgstAmount])
    const sum = (k: "taxable" | "cgstAmount" | "sgstAmount" | "igstAmount" | "totalTax") => d.hsnRows.reduce((a, h) => a + h[k], 0)
    return (
        <View style={{ fontSize: 7.5 }}>
            <View style={[s.row, s.bold, { borderTopWidth: 0.8, borderBottomWidth: 0.8, ...b }]}>
                <Text style={[cell(w.code), { textAlign: "left", paddingTop: 12 }]}>HSN/SAC</Text>
                <Text style={[cell(w.taxable), { paddingTop: 12 }]}>Taxable Amount</Text>
                {taxes.map((t) => (
                    <View key={t} style={{ width: `${parseFloat(w.rate) + parseFloat(w.amt)}%`, borderRightWidth: 0.6, ...b }}>
                        <Text style={[s.center, { padding: 3, borderBottomWidth: 0.6, ...b }]}>{t}</Text>
                        <View style={s.row}>
                            <Text style={{ width: `${(parseFloat(w.rate) / (parseFloat(w.rate) + parseFloat(w.amt))) * 100}%`, padding: 3, textAlign: "right", borderRightWidth: 0.6, ...b }}>Rate</Text>
                            <Text style={{ flexGrow: 1, padding: 3, textAlign: "right" }}>Amount</Text>
                        </View>
                    </View>
                ))}
                <Text style={[cell(w.total, true)]}>Total Tax{"\n"}Amount</Text>
            </View>
            {d.hsnRows.map((h, i) => (
                <View key={i} style={[s.row, { borderBottomWidth: 0.6, ...b }]}>
                    <Text style={[cell(w.code), { textAlign: "left" }]}>{h.hsn}</Text>
                    <Text style={cell(w.taxable)}>{fmtAmount(h.taxable, cur)}</Text>
                    {taxes.map((t) => {
                        const [r, a] = pick(h, t)
                        return <React.Fragment key={t}><Text style={cell(w.rate)}>{fmtRate(r)}%</Text><Text style={cell(w.amt)}>{fmtAmount(a, cur)}</Text></React.Fragment>
                    })}
                    <Text style={cell(w.total, true)}>{fmtAmount(h.totalTax, cur)}</Text>
                </View>
            ))}
            <View style={[s.row, s.bold]}>
                <Text style={[cell(w.code), { textAlign: "left" }]}>Total</Text>
                <Text style={cell(w.taxable)}>{fmtAmount(sum("taxable"), cur)}</Text>
                {taxes.map((t) => (
                    <Text key={t} style={cell(`${parseFloat(w.rate) + parseFloat(w.amt)}%`)}>{fmtAmount(sum(t === "IGST" ? "igstAmount" : t === "CGST" ? "cgstAmount" : "sgstAmount"), cur)}</Text>
                ))}
                <Text style={cell(w.total, true)}>{fmtAmount(sum("totalTax"), cur)}</Text>
            </View>
        </View>
    )
}

/* ───────────────────────────── Saudi sample ───────────────────────────── */
const g = { borderColor: GRID }
const AR_CH = "\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF"
// An Arabic run may hold spaces and brackets: "المجموع (شامل ضريبة القيمة المضافة)"
const AR_RUN = new RegExp(`((?:[${AR_CH}]|\\((?=[${AR_CH}]))(?:[${AR_CH}\\s()]*[${AR_CH})])?)`)

/** English and Arabic pieces of one line */
function pieces(line: string): { ar: boolean; t: string }[] {
    return line.split(AR_RUN).map((t, i) => ({ ar: i % 2 === 1, t: t.trim() })).filter((p) => p.t)
}

/**
 * Text that may mix English and Arabic. react-pdf garbles Arabic that shares a line with other text and drops
 * a letter of Arabic text, so each Arabic run is drawn on its own between right-to-left marks.
 */
function Bx({ text, box, font, align = "left" }: { text: string; box?: Style; font?: Style; align?: "left" | "right" | "center" }) {
    const justify = align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start"
    return (
        <View style={box}>
            {(text || "").split("\n").map((line, i) => {
                const ps = pieces(line)
                if (ps.length <= 1) {
                    return <Text key={i} style={[font ?? {}, { textAlign: align }]}>{ps[0] ? (ps[0].ar ? `\u200F${ps[0].t}\u200F` : ps[0].t) : " "}</Text>
                }
                return (
                    <View key={i} style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: justify }}>
                        {ps.map((p, j) => <Text key={j} style={[font ?? {}, { marginRight: j < ps.length - 1 ? 3 : 0 }]}>{p.ar ? `\u200F${p.t}\u200F` : p.t}</Text>)}
                    </View>
                )
            })}
        </View>
    )
}

/** English | value | Arabic table rows (seller, buyer, invoice details) */
function TriTable({ head, rows, widths }: { head?: [string, string]; rows: [string, string, string][]; widths: [string, string, string] }) {
    return (
        <View style={{ borderWidth: 0.6, ...g }}>
            {head ? (
                <View style={[s.row, { backgroundColor: HEAD }]}>
                    <Bx text={head[0]} box={{ width: "50%", padding: 3 }} font={s.bold} />
                    <Bx text={head[1]} box={{ width: "50%", padding: 3 }} font={s.bold} align="right" />
                </View>
            ) : null}
            {rows.map(([en, v, ar], i) => (
                <View key={en} style={[s.row, { borderTopWidth: head || i > 0 ? 0.6 : 0, ...g }]} wrap={false}>
                    <Bx text={en} box={{ width: widths[0], padding: 3, borderRightWidth: 0.6, ...g }} font={head ? undefined : s.bold} />
                    <Bx text={v} box={{ width: widths[1], padding: 3, borderRightWidth: 0.6, ...g }} align="center" />
                    <Bx text={ar} box={{ width: widths[2], padding: 3 }} align="right" />
                </View>
            ))}
        </View>
    )
}

function SaudiPdf({ invoice, d, logo, qr }: { invoice: InvoiceDB; d: StandardInvoiceData; logo: string | null; qr: string | null }) {
    const cur = d.currency
    const money = (n: number) => `${fmtAmount(n, cur)} ${cur}`
    const sl = d.seller
    const sa = sl.address
    const ba = d.buyer.address
    const party = (name: string, a: typeof sa, vat: string, cr?: string): [string, string, string][] => [
        ["Name", name, AR.name],
        ["Building No", a.buildingNo || "", AR.buildingNo],
        ["Street Name", a.street || "", AR.street],
        ["District", a.district || "", AR.district],
        ["City", a.city || "", AR.city],
        ["Country", a.country || "", AR.country],
        ["Postal Code", a.postalCode || a.zip || "", AR.postalCode],
        ["Additional No", a.additionalNo || "", AR.additionalNo],
        ...(cr ? [["CR No", cr, AR.crNo] as [string, string, string]] : []),
        ["Vat Number", vat, AR.vatNumber],
    ]
    const info: [string, string, string][] = [
        [d.labels.numberSa, invoice.invoice_number, d.labels.numberAr],
        [d.labels.dateSa, fmtDateSaudi(invoice.invoice_date), d.labels.dateAr],
        ...(invoice.valid_until ? [[d.labels.dueSa, fmtDateSaudi(invoice.valid_until), d.labels.dueAr] as [string, string, string]] : []),
        [d.labels.refSa, invoice.reference || "", d.labels.refAr],
        ...(d.isQuote || d.isCreditNote ? [] : [["Quotation Number", invoice.quotation_number || "", AR.quotationNumber] as [string, string, string]]),
    ]
    const itemCols: { w: string; en: string; ar: string; cell: (l: StandardLine) => string; left?: boolean }[] = [
        { w: "20%", en: "Nature of goods\nor services", ar: AR.goods, cell: (l) => [l.name, l.description, l.discountNote, l.discountNoteAr].filter(Boolean).join("\n"), left: true },
        { w: "11%", en: "Unit Price", ar: AR.unitPrice, cell: (l) => money(l.rate) },
        { w: "8%", en: "Quantity", ar: AR.quantity, cell: (l) => fmtAmount(l.qty, cur) },
        { w: "7%", en: "UoM", ar: AR.uom, cell: (l) => l.unit },
        { w: "14%", en: "Taxable\nAmount", ar: AR.taxable, cell: (l) => money(l.taxable) },
        { w: "8%", en: "Tax Rate", ar: AR.taxRate, cell: (l) => `${fmtAmount(l.taxRate, cur)} %` },
        { w: "12%", en: "Tax Amount", ar: AR.taxAmount, cell: (l) => money(l.taxAmount) },
        { w: "20%", en: "Item Subtotal\n(Including VAT)", ar: AR.itemSubtotal, cell: (l) => money(l.totalWithTax) },
    ]
    const titleEn = d.title.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase())
    const contact = [sl.phone, sl.email, sl.website, sl.taxId ? `VAT Number: ${sl.taxId}` : ""].filter(Boolean)

    return (
        <View>
            {/* Header: English | logo | Arabic */}
            <View style={[s.row, { alignItems: "flex-end" }]}>
                <View style={{ width: "40%" }}>
                    <Bx text={sl.name} font={s.bold} />
                    {[sa.street, sa.district, sa.city, sa.country].filter(Boolean).map((l, i) => <Bx key={i} text={l as string} />)}
                </View>
                <View style={{ width: "20%", alignItems: "center" }}>
                    {/* eslint-disable-next-line jsx-a11y/alt-text */}
                    {logo ? <Image src={logo} style={{ height: 60, maxWidth: 110, objectFit: "contain" }} /> : null}
                </View>
                <View style={{ width: "40%" }}>
                    {sl.nameAr ? <Bx text={sl.nameAr} font={s.bold} align="right" /> : null}
                    {sl.addressArLines.map((l, i) => <Bx key={i} text={l} align="right" />)}
                </View>
            </View>
            <View style={[s.row, { marginTop: 3, borderWidth: 0.6, ...g }]}>
                <View style={[s.row, { width: "50%", padding: 2, borderRightWidth: 0.6, ...g }]}>
                    <Text style={{ width: "25%" }}>CR No. :</Text><Text style={[s.center, { width: "40%" }]}>{sl.crNumber}</Text><Bx text={AR.crNo} box={{ width: "35%" }} align="right" />
                </View>
                <View style={[s.row, { width: "50%", padding: 2 }]}>
                    <Text style={{ width: "25%" }}>VAT No.:</Text><Text style={[s.center, { width: "40%" }]}>{sl.taxId}</Text><Bx text={AR.vatNo} box={{ width: "35%" }} align="right" />
                </View>
            </View>
            <Bx text={`${titleEn}${d.titleAr ? ` / ${d.titleAr}` : ""}`} box={{ marginTop: 6, padding: 3, backgroundColor: HEAD, borderWidth: 0.6, ...g }} font={s.bold} align="center" />

            {/* Invoice details + QR */}
            <View style={[s.row, { marginTop: 16, alignItems: "flex-start", justifyContent: "space-between" }]}>
                <View style={{ width: "72%" }}>
                    <TriTable rows={info} widths={["28%", "44%", "28%"]} />
                </View>
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                {qr ? <Image src={qr} style={{ width: 90, height: 90 }} /> : null}
            </View>

            {/* Seller | Buyer */}
            <View style={[s.row, { marginTop: 14, justifyContent: "space-between", alignItems: "flex-start" }]}>
                <View style={{ width: "48.5%" }}>
                    <TriTable head={["Seller", AR.seller]} rows={party(sl.nameAr ? `${sl.name}\n${sl.nameAr}` : sl.name, sa, sl.taxId)} widths={["30%", "45%", "25%"]} />
                </View>
                <View style={{ width: "48.5%" }}>
                    <TriTable head={["Buyer", AR.buyer]} rows={party(d.buyer.name, ba, d.buyer.taxId, d.buyer.crNumber)} widths={["30%", "45%", "25%"]} />
                </View>
            </View>

            {/* Items */}
            <View style={{ marginTop: 8, borderWidth: 0.6, ...g }}>
                <View style={[s.row, { backgroundColor: HEAD }]}>
                    <Bx text="Description" box={{ width: "50%", padding: 2 }} font={s.bold} />
                    <Bx text={AR.description} box={{ width: "50%", padding: 2 }} font={s.bold} align="right" />
                </View>
                {/* Column headings repeat on each page the items run onto */}
                <View fixed style={[s.row, { borderTopWidth: 0.6, ...g, backgroundColor: "#f0f0f0" }]}>
                    {itemCols.map((c, i) => (
                        <Bx key={c.en} text={`${c.en}\n${c.ar}`} box={{ width: c.w, padding: 2, borderRightWidth: i === itemCols.length - 1 ? 0 : 0.6, ...g }} align="center" />
                    ))}
                </View>
                {d.lines.map((l) => (
                    <View key={l.n} style={[s.row, { borderTopWidth: 0.6, ...g }]} wrap={false}>
                        {itemCols.map((c, i) => (
                            <Bx key={c.en} text={c.cell(l)} box={{ width: c.w, padding: 3, borderRightWidth: i === itemCols.length - 1 ? 0 : 0.6, ...g }} align={c.left ? "left" : "right"} />
                        ))}
                    </View>
                ))}
            </View>

            {/* Totals */}
            <View style={{ marginTop: 8, borderWidth: 0.6, ...g }} wrap={false}>
                <View style={[s.row, { backgroundColor: HEAD }]}>
                    <Bx text="Total Amounts" box={{ width: "40%", padding: 3 }} font={s.bold} />
                    <Bx text={`${cur} ${AR.totalAmounts} (${AR.riyal})`} box={{ width: "60%", padding: 3 }} font={s.bold} align="right" />
                </View>
                {([
                    ["Total (Excluding VAT)", AR.totalExVat, d.totals.subtotal],
                    ["Discount", AR.discount, d.totals.discount],
                    ["Total VAT", AR.totalVat, d.totals.taxTotal],
                    [d.labels.totalSa, d.labels.totalAr, d.totals.total],
                ] as [string, string, number][]).map(([en, ar, v]) => (
                    <View key={en} style={[s.row, { borderTopWidth: 0.6, ...g }]}>
                        <Bx text={en} box={{ width: "32%", padding: 3, borderRightWidth: 0.6, ...g }} font={s.bold} />
                        <Bx text={ar} box={{ width: "50%", padding: 3, borderRightWidth: 0.6, ...g }} align="right" />
                        <Bx text={money(v)} box={{ width: "18%", padding: 3 }} align="right" />
                    </View>
                ))}
            </View>

            {d.words ? <Strip label="AMOUNT INVOICED" labelAr={AR.amountInvoiced} value={d.words} /> : null}
            {d.bankOneLine ? <Strip label="BANK NAME" labelAr={AR.bankName} value={d.bankOneLine} /> : null}
            {d.notes ? <Bx text={`Notes: ${d.notes}`} box={{ marginTop: 6 }} /> : null}
            {d.terms ? <Bx text={`Terms & Conditions: ${d.terms}`} box={{ marginTop: 3 }} /> : null}

            {/* Footer: contact line */}
            <View style={{ marginTop: 24, borderTopWidth: 0.8, borderColor: "#000", paddingTop: 3 }} wrap={false}>
                <Text style={s.right}>{contact.join("     ")}</Text>
                {d.footer ? <Bx text={d.footer} box={{ marginTop: 3, paddingTop: 3, borderTopWidth: 0.6, borderColor: GRID }} font={s.muted} align="center" /> : null}
            </View>
        </View>
    )
}

function Strip({ label, labelAr, value }: { label: string; labelAr: string; value: string }) {
    return (
        <View style={[s.row, { marginTop: 8, borderWidth: 0.6, ...g }]} wrap={false}>
            <Bx text={`${label}/${labelAr}`} box={{ width: "38%", padding: 3, backgroundColor: HEAD, borderRightWidth: 0.6, ...g }} font={s.bold} />
            <Bx text={value} box={{ width: "62%", padding: 3 }} />
        </View>
    )
}
