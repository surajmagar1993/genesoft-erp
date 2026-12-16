/**
 * A customer's statement of account as a PDF: the business's letterhead, the customer, the period,
 * opening balance, every invoice, payment, credit note and refund with the running balance, and the
 * closing balance. Figures come from customerStatementDocument (the same ones the customer page shows).
 */
import React from "react"
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer"
import type { Style } from "@react-pdf/stylesheet"
import { isOwnStorageUrl } from "@/lib/storage"
import { fmtAmount } from "@/lib/invoice-standard"
import { ENTRY_LABEL, type CustomerStatementDocument } from "@/lib/customer-statement"
import { PDF_FONT, registerPdfFonts } from "./fonts"
import { PdfPoweredBy } from "./powered-by"

const LINE = "#bbbbbb"
const s = StyleSheet.create({
    page: { fontFamily: PDF_FONT, fontSize: 8, color: "#000", padding: 28, paddingBottom: 36 },
    body: { fontSize: 8, lineHeight: 1.35 },
    bold: { fontWeight: "bold" },
    row: { flexDirection: "row" },
    muted: { color: "#555" },
    th: { fontWeight: "bold", backgroundColor: "#f2f2f2" },
})

// Date, type, reference, debit, credit, balance
const W = ["12%", "13%", "36%", "13%", "13%", "13%"]
const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })

function Row({ cells, style, fixed = false }: { cells: string[]; style?: Style | Style[]; fixed?: boolean }) {
    return (
        <View style={[s.row, { borderBottomWidth: 0.5, borderColor: LINE }, ...(Array.isArray(style) ? style : style ? [style] : [])]} wrap={false} fixed={fixed}>
            {cells.map((c, i) => (
                <Text key={i} style={{ width: W[i], padding: 3, textAlign: i >= 3 ? "right" : "left" }}>{c}</Text>
            ))}
        </View>
    )
}

export function StatementPdf({ doc }: { doc: CustomerStatementDocument }) {
    registerPdfFonts()
    const cur = doc.currency
    const money = (n: number) => fmtAmount(n, cur)
    const logo = doc.seller.logo && isOwnStorageUrl(doc.seller.logo, "tenant-logos") ? doc.seller.logo : null
    const period = doc.from || doc.to ? `${doc.from ? day(doc.from) : "Start"} to ${doc.to ? day(doc.to) : day(new Date().toISOString())}` : "All transactions"
    return (
        <Document title={`Statement of account – ${doc.customer.name}`} author={doc.seller.name}>
            <Page size="A4" style={s.page}>
                <View style={s.body}>
                    {/* Letterhead */}
                    <View style={[s.row, { justifyContent: "space-between", alignItems: "flex-end", borderBottomWidth: 0.8, borderColor: LINE, paddingBottom: 8 }]}>
                        <View style={[s.row, { alignItems: "flex-start" }]}>
                            {/* eslint-disable-next-line jsx-a11y/alt-text */}
                            {logo && <Image src={logo} style={{ height: 40, maxWidth: 120, objectFit: "contain", marginRight: 10 }} />}
                            <View>
                                <Text style={[s.bold, { fontSize: 11.5, lineHeight: 1.2 }]}>{doc.seller.name}</Text>
                                {doc.seller.addressLines.map((l, i) => <Text key={i}>{l}</Text>)}
                                {doc.seller.phone ? <Text>{doc.seller.phone}</Text> : null}
                                {doc.seller.email ? <Text>{doc.seller.email}</Text> : null}
                            </View>
                        </View>
                        <Text style={{ fontSize: 18, lineHeight: 1.1, color: "#333" }}>Statement of account</Text>
                    </View>

                    {/* Customer and period */}
                    <View style={[s.row, { justifyContent: "space-between", marginTop: 10, marginBottom: 10 }]}>
                        <View>
                            <Text style={s.muted}>To</Text>
                            <Text style={s.bold}>{doc.customer.name}</Text>
                            {doc.customer.addressLines.map((l, i) => <Text key={i}>{l}</Text>)}
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                            <Text style={s.muted}>Period</Text>
                            <Text style={s.bold}>{period}</Text>
                            <Text style={[s.muted, { marginTop: 4 }]}>Balance due</Text>
                            <Text style={[s.bold, { fontSize: 11 }]}>{cur} {money(doc.closing)}</Text>
                        </View>
                    </View>

                    {/* Entries; the heading repeats on every page */}
                    <View style={{ borderTopWidth: 0.5, borderColor: LINE }}>
                        <Row cells={["Date", "Type", "Reference", "Debit", "Credit", "Balance"]} style={s.th} fixed />
                        {doc.from ? <Row cells={[day(doc.from), "Opening balance", "", "", "", money(doc.opening)]} style={s.bold} /> : null}
                        {doc.shown.map((e) => (
                            <Row key={e.id} cells={[
                                day(e.date),
                                ENTRY_LABEL[e.type] ?? e.type,
                                e.description ? `${e.reference}\n${e.description}` : e.reference,
                                e.debit > 0 ? money(e.debit) : "",
                                e.credit > 0 ? money(e.credit) : "",
                                money(e.balance),
                            ]} />
                        ))}
                        {doc.shown.length === 0 ? <Text style={[s.muted, { padding: 3 }]}>No transactions in this period.</Text> : null}
                        <Row cells={["", "", "Closing balance", money(doc.totals.debit), money(doc.totals.credit), money(doc.closing)]} style={[s.bold, { backgroundColor: "#f2f2f2" }]} />
                    </View>
                    <Text style={[s.muted, { marginTop: 6 }]}>Amounts in {cur}. A positive balance is owed to {doc.seller.name}; a negative one is credit in your favour.</Text>
                </View>
                <PdfPoweredBy pageLabel="of" />
            </Page>
        </Document>
    )
}

export const renderStatementPdf = (doc: CustomerStatementDocument) => renderToBuffer(<StatementPdf doc={doc} />)

/** The PDF as a download ("attachment") or shown in the browser ("inline", shared links) */
export function statementPdfResponse(buffer: Buffer, customer: string, disposition: "attachment" | "inline") {
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="Statement-${customer.replace(/[^\w.-]+/g, "_").slice(0, 60)}.pdf"`,
      "Content-Length": String(buffer.byteLength),
      "Cache-Control": "private, no-store",
    },
  })
}
