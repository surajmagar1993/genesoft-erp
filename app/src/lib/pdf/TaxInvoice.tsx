/**
 * TaxInvoice.tsx
 * @react-pdf/renderer — GST-compliant Indian Tax Invoice.
 * Renders both intra-state (CGST+SGST) and inter-state (IGST) invoices.
 */
import { isOwnStorageUrl } from "@/lib/storage"
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Image,
} from "@react-pdf/renderer"
import type { InvoiceDB, InvoiceLineItemDB } from "@/app/actions/sales/invoices"
import { computeInvoiceGstSummary, computeHsnSummary, invoiceDiscountFraction } from "@/lib/gst-engine"
import { COMPANY } from "@/lib/constants/company"
import { getCurrencySymbol } from "@/lib/utils"
import { accentShades, DEFAULT_INVOICE_DESIGN } from "@/lib/invoice-design"

// ─── Styles ──────────────────────────────────────────────────────────────────
const colors = {
  primary: "#1e40af",   // blue-800
  light: "#eff6ff",     // blue-50
  border: "#cbd5e1",    // slate-300
  muted: "#64748b",     // slate-500
  text: "#0f172a",      // slate-900
  white: "#ffffff",
}

const s = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 8,
    color: colors.text,
    padding: 32,
    lineHeight: 1.4,
  },
  // ── Header
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
    paddingBottom: 12,
    borderBottom: `1.5 solid ${colors.primary}`,
  },
  logo: { maxHeight: 48, maxWidth: 160, objectFit: "contain", marginBottom: 6 },
  companyName: { fontSize: 16, fontFamily: "Helvetica-Bold", color: colors.primary },
  companyAddress: { fontSize: 7.5, color: colors.muted, marginTop: 2 },
  companyGstin: { fontSize: 7.5, color: colors.muted },
  invoiceLabel: {
    fontSize: 18,
    fontFamily: "Helvetica-Bold",
    color: colors.primary,
    textAlign: "right",
  },
  invoiceMeta: { fontSize: 8, textAlign: "right", color: colors.muted, marginTop: 4 },
  invoiceMetaValue: { color: colors.text, fontFamily: "Helvetica-Bold" },
  // ── Party Info
  partiesRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 14,
  },
  partyBox: {
    flex: 1,
    border: `1 solid ${colors.border}`,
    borderRadius: 4,
    padding: 8,
  },
  partyLabel: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: colors.muted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  partyName: { fontSize: 9, fontFamily: "Helvetica-Bold", marginBottom: 2 },
  partyDetail: { fontSize: 7.5, color: colors.muted, marginBottom: 1 },
  // ── Table
  table: { marginBottom: 12 },
  tableHeaderRow: {
    flexDirection: "row",
    backgroundColor: colors.primary,
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderRadius: 3,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderBottom: `0.5 solid ${colors.border}`,
  },
  tableRowAlt: { backgroundColor: colors.light },
  thText: { color: colors.white, fontFamily: "Helvetica-Bold", fontSize: 7 },
  tdText: { fontSize: 7.5 },
  // column widths (% of page width)
  colSr: { width: "4%" },
  colName: { width: "18%" },
  colHsn: { width: "8%" },
  colQty: { width: "5%", textAlign: "right" },
  colPrice: { width: "9%", textAlign: "right" },
  colTaxable: { width: "9%", textAlign: "right" },
  colGstPct: { width: "5%", textAlign: "right" },
  colGstAmt: { width: "8%", textAlign: "right" },
  colTotal: { width: "10%", textAlign: "right" },
  // ── Summary
  summarySection: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
    gap: 12,
  },
  gstBox: {
    flex: 1,
    border: `1 solid ${colors.border}`,
    borderRadius: 4,
    padding: 8,
  },
  gstBoxTitle: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: colors.muted,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  gstRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 2 },
  gstLabel: { fontSize: 7.5, color: colors.muted },
  gstValue: { fontSize: 7.5, fontFamily: "Helvetica-Bold" },
  totalsBox: {
    width: "42%",
    border: `1 solid ${colors.border}`,
    borderRadius: 4,
    padding: 8,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 3,
  },
  totalLabel: { fontSize: 8, color: colors.muted },
  totalValue: { fontSize: 8, fontFamily: "Helvetica-Bold" },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: colors.primary,
    padding: 6,
    borderRadius: 3,
    marginTop: 6,
  },
  grandTotalLabel: { fontSize: 9, color: colors.white, fontFamily: "Helvetica-Bold" },
  grandTotalValue: { fontSize: 9, color: colors.white, fontFamily: "Helvetica-Bold" },
  // ── Amount in words
  amountWords: {
    fontSize: 7.5,
    color: colors.muted,
    fontStyle: "italic",
    marginBottom: 12,
    padding: 6,
    backgroundColor: colors.light,
    borderRadius: 3,
  },
  // ── HSN Summary Table
  hsnTable: { marginBottom: 16 },
  hsnHeader: {
    flexDirection: "row",
    backgroundColor: "#f8fafc",
    borderBottom: `1 solid ${colors.border}`,
    paddingVertical: 4,
  },
  hsnRow: {
    flexDirection: "row",
    borderBottom: `0.5 solid ${colors.border}`,
    paddingVertical: 3,
  },
  hsnCol: { fontSize: 7, color: colors.muted },
  hsnColHsn: { width: "20%" },
  hsnColTaxable: { width: "20%", textAlign: "right" },
  hsnColRate: { width: "15%", textAlign: "right" },
  hsnColAmt: { width: "20%", textAlign: "right" },
  hsnColTotal: { width: "25%", textAlign: "right" },

  // ── Bank Details Box
  bankDetailsBox: {
    border: `1 solid ${colors.border}`,
    borderRadius: 4,
    padding: 8,
    marginBottom: 14,
    width: "60%",
  },
  bankRow: { flexDirection: "row", marginBottom: 2 },
  bankLabel: { fontSize: 7, width: "30%", color: colors.muted },
  bankValue: { fontSize: 7, fontFamily: "Helvetica-Bold" },
  // ── Notes / T&C
  sectionTitle: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: colors.muted,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  sectionText: { fontSize: 7.5, color: colors.muted, marginBottom: 10 },
  // ── Bottom Layout
  bottomLayout: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginTop: 10,
    marginBottom: 8,
  },
  bottomLeftCol: {
    width: "58%",
  },
  bottomRightCol: {
    width: "38%",
    alignItems: "flex-end",
  },
  declarationBox: {
    border: `0.5 solid ${colors.border}`,
    backgroundColor: colors.light,
    borderRadius: 3,
    padding: 6,
    marginTop: 6,
    marginBottom: 6,
  },
  declarationTitle: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: colors.primary,
    marginBottom: 2,
    textTransform: "uppercase",
  },
  declarationText: {
    fontSize: 6.5,
    color: colors.text,
    lineHeight: 1.3,
  },
  termsBox: {
    marginTop: 6,
    marginBottom: 6,
  },
  termLine: {
    fontSize: 6.8,
    color: colors.muted,
    marginBottom: 2,
    lineHeight: 1.25,
  },
  signatureCard: {
    width: "100%",
    border: `1 solid ${colors.border}`,
    borderRadius: 4,
    padding: 8,
    backgroundColor: "#ffffff",
    alignItems: "center",
  },
  signatureCompany: {
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
    color: colors.primary,
    textAlign: "center",
    marginBottom: 4,
  },
  signatureArea: {
    height: 46,
    width: "100%",
    justifyContent: "center",
    alignItems: "center",
    marginVertical: 4,
  },
  signatureImage: {
    height: 42,
    maxWidth: 130,
    objectFit: "contain",
  },
  digitalSealBox: {
    border: `1 dashed ${colors.primary}`,
    borderRadius: 3,
    padding: 4,
    alignItems: "center",
    backgroundColor: colors.light,
    width: "100%",
  },
  digitalSealBadge: {
    fontSize: 6.5,
    fontFamily: "Helvetica-Bold",
    color: colors.primary,
    letterSpacing: 0.5,
  },
  digitalSealSignatory: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: colors.text,
    marginTop: 2,
    textAlign: "center",
  },
  digitalSealMeta: {
    fontSize: 6,
    color: colors.muted,
    textAlign: "center",
  },
  digitalSealDate: {
    fontSize: 5.5,
    color: colors.muted,
    marginTop: 1,
  },
  signatoryFooter: {
    borderTop: `0.5 solid ${colors.border}`,
    width: "100%",
    paddingTop: 4,
    marginTop: 4,
    alignItems: "center",
  },
  signatoryDesignationText: {
    fontSize: 6.8,
    fontFamily: "Helvetica-Bold",
    color: colors.muted,
    textTransform: "uppercase",
  },
  proformaTag: {
    backgroundColor: "#fef3c7",
    border: "0.5 solid #f59e0b",
    borderRadius: 2,
    paddingVertical: 1,
    paddingHorizontal: 4,
    alignSelf: "flex-end",
    marginTop: 2,
    marginBottom: 3,
  },
  proformaTagText: {
    fontSize: 6,
    fontFamily: "Helvetica-Bold",
    color: "#b45309",
    textTransform: "uppercase",
  },
  // ── Footer
  footer: {
    position: "absolute",
    bottom: 24,
    left: 32,
    right: 32,
    borderTop: `0.5 solid ${colors.border}`,
    paddingTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  footerText: { fontSize: 7, color: colors.muted },
})

// ─── Helpers ─────────────────────────────────────────────────────────────────
function fmt(n: number | null | undefined): string {
  if (n == null) return "0.00"
  return n.toFixed(2)
}

function fmtDate(d: string | null | undefined, locale = "en-IN"): string {
  if (!d) return "—"
  return new Date(d).toLocaleDateString(locale, { timeZone: "UTC", 
    day: "2-digit", month: "short", year: "numeric",
  })
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen"]
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]

function numToWords(n: number, currencyCode: string = "INR"): string {
  const amount = Math.floor(n)
  const paise = Math.round((n - amount) * 100)
  
  const currencyName = currencyCode === "INR" ? "Rupees" : (currencyCode === "USD" ? "Dollars" : currencyCode)
  const subCurrencyName = currencyCode === "INR" ? "Paise" : (currencyCode === "USD" ? "Cents" : "Sub-units")

  function chunk(num: number): string {
    if (num === 0) return ""
    if (num < 20) return ONES[num] + " "
    if (num < 100) return TENS[Math.floor(num / 10)] + " " + ONES[num % 10] + " "
    return ONES[Math.floor(num / 100)] + " Hundred " + chunk(num % 100)
  }

  function convert(num: number): string {
    if (num === 0) return "Zero"
    let result = ""
    const cr = Math.floor(num / 10000000); num %= 10000000
    const lk = Math.floor(num / 100000); num %= 100000
    const th = Math.floor(num / 1000); num %= 1000
    const hu = Math.floor(num / 100); num %= 100
    if (cr) result += chunk(cr) + "Crore "
    if (lk) result += chunk(lk) + "Lakh "
    if (th) result += chunk(th) + "Thousand "
    if (hu) result += ONES[hu] + " Hundred "
    if (num) result += chunk(num)
    return result.trim()
  }

  let words = convert(amount) + " " + currencyName
  if (paise > 0) words += " and " + convert(paise) + " " + subCurrencyName
  return words + " Only"
}

export const TEMPLATE_PALETTES: Record<string, { primary: string; light: string; border: string }> = {
  MODERN: { primary: "#4f46e5", light: "#eef2ff", border: "#c7d2fe" },
  CLASSIC: { primary: "#0f172a", light: "#f8fafc", border: "#64748b" },
  MINIMALIST: { primary: "#18181b", light: "#ffffff", border: "#e4e4e7" },
  COMPACT: { primary: "#0d9488", light: "#f0fdfa", border: "#99f6e4" },
  CREATIVE: { primary: "#7c3aed", light: "#f5f3ff", border: "#ddd6fe" },
}

// ─── Main Component ───────────────────────────────────────────────────────────
interface TaxInvoiceProps {
  invoice: InvoiceDB
  templateId?: "MODERN" | "CLASSIC" | "MINIMALIST" | "COMPACT" | "CREATIVE"
  /** KSA ZATCA phase 1 QR code as a PNG data URL */
  zatcaQrDataUrl?: string | null
}

export function TaxInvoice({ invoice, templateId, zatcaQrDataUrl }: TaxInvoiceProps) {
  const chosenTemplate = (templateId || invoice.template_id || "MODERN").toUpperCase()
  const design = invoice.design ?? DEFAULT_INVOICE_DESIGN
  const show = design.show
  const shades = design.accentColor ? accentShades(design.accentColor) : null
  const palette = shades
    ? { primary: shades.accent, light: shades.tint, border: shades.soft }
    : TEMPLATE_PALETTES[chosenTemplate] || TEMPLATE_PALETTES.MODERN

  const items: InvoiceLineItemDB[] = invoice.invoice_line_items ?? []
  const supplyType = invoice.supply_type ?? "intra"
  const isIntra = supplyType === "intra"
  // Outside India there is one tax line (VAT / GST / sales tax) instead of CGST/SGST/IGST
  const isSingle = supplyType === "single"
  const isIndia = !isSingle
  const taxLabel = invoice.tax_label || "GST"
  const taxIdLabel = invoice.tax_id_label || "GSTIN"

  // Tenant/Supplier info with fallback to COMPANY
  const tenant = invoice.tenants
  // Default parsing for address if it's JSON
  let addressObj: Record<string, string> = {}
  try {
    if (typeof tenant?.address === "string") {
      addressObj = JSON.parse(tenant.address)
    } else if (tenant?.address && typeof tenant.address === "object") {
      addressObj = tenant.address as Record<string, string>
    }
  } catch {}

  const supplierName = tenant?.name || COMPANY.name
  // Only logos in our own storage (or an embedded PNG/JPEG) are drawn: the renderer fetches the
  // address, so it must never be one a user typed in
  const rawLogo = tenant?.logo_url || ""
  const logoSrc = !show.logo ? null : /^data:image\/(png|jpe?g);base64,/.test(rawLogo) || isOwnStorageUrl(rawLogo, "tenant-logos") ? rawLogo : null
  const supplierAddress = addressObj.street || COMPANY.address
  const supplierGstin = invoice.supplier_gstin || COMPANY.gstin
  const supplierState = invoice.supplier_state || COMPANY.state

  const isTaxExempt = Boolean(invoice.is_tax_exempt)
  const taxExemptionReason = invoice.tax_exemption_reason ?? undefined
  const taxExemptionCertificate = invoice.tax_exemption_certificate ?? undefined

  const summary = computeInvoiceGstSummary(
    items.map((li) => ({
      qty: li.qty,
      unitPrice: li.unit_price,
      gstRate: isTaxExempt ? 0 : li.tax_percent,
      isExempt: isTaxExempt,
    })),
    supplyType,
    invoice.discount ?? 0,
    invoice.discount_type ?? "PERCENT",
    {
      isTaxExempt,
      taxExemptionReason,
      taxExemptionCertificate,
    }
  )

  const currencySymbol = getCurrencySymbol(invoice.currency_code)

  const hsnSummaryList = computeHsnSummary(
    items.map((li) => ({
      qty: li.qty,
      unitPrice: li.unit_price,
      gstRate: isTaxExempt ? 0 : li.tax_percent,
      hsnSac: li.hsn_sac,
      isExempt: isTaxExempt,
    })),
    supplyType,
    invoiceDiscountFraction(items.map((li) => ({ qty: li.qty, unitPrice: li.unit_price })), invoice.discount ?? 0, invoice.discount_type ?? "PERCENT")
  )

  // Bank Info from tenant.settings
  const bank = (tenant?.settings?.bank_details || {}) as {
    bank_name?: string
    account_name?: string
    account_number?: string
    ifsc_code?: string
    branch_name?: string
    [key: string]: unknown
  }
  const hasBank = bank.bank_name && bank.account_number

  const isProforma = invoice.type === "PROFORMA"

  return (
    <Document>
      <Page size="A4" style={s.page}>

        {/* ── Header ── */}
        <View style={[s.headerRow, { borderBottomColor: palette.primary }]}>
          <View>
            {logoSrc ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={logoSrc} style={s.logo} />
            ) : null}
            <Text style={[s.companyName, { color: palette.primary }]}>{supplierName}</Text>
            {supplierAddress ? <Text style={s.companyAddress}>{supplierAddress}</Text> : null}
            {supplierGstin ? <Text style={s.companyGstin}>{taxIdLabel}: {supplierGstin}</Text> : null}
          </View>
          <View>
            <Text style={[s.invoiceLabel, isProforma ? { color: "#b45309" } : { color: palette.primary }]}>
              {isProforma ? "PROFORMA INVOICE" : (invoice.invoice_title || "Tax Invoice").toUpperCase()}
            </Text>
            {isProforma && (
              <View style={s.proformaTag}>
                <Text style={s.proformaTagText}>Quotation / Non-Tax Document</Text>
              </View>
            )}
            {zatcaQrDataUrl ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={zatcaQrDataUrl} style={{ width: 72, height: 72, marginTop: 6, alignSelf: "flex-end" }} />
            ) : null}
            <Text style={s.invoiceMeta}>
              <Text>No: </Text>
              <Text style={s.invoiceMetaValue}>{invoice.invoice_number}</Text>
            </Text>
            <Text style={s.invoiceMeta}>
              <Text>Date: </Text>
              <Text style={s.invoiceMetaValue}>{fmtDate(invoice.invoice_date, invoice.locale)}</Text>
            </Text>
            {invoice.valid_until && (
              <Text style={s.invoiceMeta}>
                <Text>Valid Until: </Text>
                <Text style={s.invoiceMetaValue}>{fmtDate(invoice.valid_until, invoice.locale)}</Text>
              </Text>
            )}
            {invoice.reference && (
              <Text style={s.invoiceMeta}>
                <Text>Ref: </Text>
                <Text style={s.invoiceMetaValue}>{invoice.reference}</Text>
              </Text>
            )}
          </View>
        </View>

        {/* ── Party Details ── */}
        <View style={s.partiesRow}>
          {/* Supplier */}
          <View style={s.partyBox}>
            <Text style={s.partyLabel}>From (Supplier)</Text>
            <Text style={s.partyName}>{supplierName}</Text>
            {supplierAddress ? <Text style={s.partyDetail}>{supplierAddress}</Text> : null}
            {supplierGstin ? <Text style={s.partyDetail}>{taxIdLabel}: {supplierGstin}</Text> : null}
            {isIndia && supplierState ? <Text style={s.partyDetail}>State: {supplierState}</Text> : null}
          </View>
          {/* Customer */}
          <View style={s.partyBox}>
            <Text style={s.partyLabel}>Bill To (Customer)</Text>
            <Text style={s.partyName}>{invoice.customer_name}</Text>
            {invoice.customer_email && (
              <Text style={s.partyDetail}>{invoice.customer_email}</Text>
            )}
            {invoice.customer_gstin && (
              <Text style={s.partyDetail}>{taxIdLabel}: {invoice.customer_gstin}</Text>
            )}
            {isIndia && (
              <>
                <Text style={s.partyDetail}>
                  Place of Supply: {invoice.place_of_supply || "—"}
                </Text>
                <Text style={s.partyDetail}>
                  Supply Type: {isIntra ? "Intra-State (CGST + SGST)" : "Inter-State (IGST)"}
                </Text>
              </>
            )}
          </View>
        </View>

        {/* ── Line Items Table ── */}
        <View style={s.table}>
          {/* Header */}
          <View style={[s.tableHeaderRow, { backgroundColor: palette.primary }]}>
            <Text style={[s.thText, s.colSr]}>#</Text>
            <Text style={[s.thText, s.colName]}>Item / Description</Text>
            <Text style={[s.thText, s.colHsn]}>{isIndia ? "HSN/SAC" : "Code"}</Text>
            <Text style={[s.thText, s.colQty]}>Qty</Text>
            <Text style={[s.thText, s.colPrice]}>Rate</Text>
            <Text style={[s.thText, s.colTaxable]}>Taxable</Text>
            {isSingle ? (
              <>
                <Text style={[s.thText, s.colGstPct]}>{taxLabel}%</Text>
                <Text style={[s.thText, s.colGstAmt]}>{taxLabel}{currencySymbol}</Text>
              </>
            ) : isIntra ? (
              <>
                <Text style={[s.thText, s.colGstPct]}>CGST%</Text>
                <Text style={[s.thText, s.colGstAmt]}>CGST{currencySymbol}</Text>
                <Text style={[s.thText, s.colGstPct]}>SGST%</Text>
                <Text style={[s.thText, s.colGstAmt]}>SGST{currencySymbol}</Text>
              </>
            ) : (
              <>
                <Text style={[s.thText, s.colGstPct]}>IGST%</Text>
                <Text style={[s.thText, s.colGstAmt]}>IGST{currencySymbol}</Text>
              </>
            )}
            <Text style={[s.thText, s.colTotal]}>Total ({currencySymbol})</Text>
          </View>

          {/* Rows */}
          {items.map((item, idx) => {
            const taxable = item.qty * item.unit_price
            const rowTotal = taxable + item.cgst_amount + item.sgst_amount + item.igst_amount + (item.vat_amount || 0)
            return (
              <View
                key={item.id}
                style={[s.tableRow, idx % 2 === 1 ? s.tableRowAlt : {}]}
              >
                <Text style={[s.tdText, s.colSr]}>{idx + 1}</Text>
                <Text style={[s.tdText, s.colName]}>
                  {item.product_name}
                  {item.description ? `\n${item.description}` : ""}
                </Text>
                <Text style={[s.tdText, s.colHsn]}>{item.hsn_sac || "—"}</Text>
                <Text style={[s.tdText, s.colQty]}>{item.qty}</Text>
                <Text style={[s.tdText, s.colPrice]}>{fmt(item.unit_price)}</Text>
                <Text style={[s.tdText, s.colTaxable]}>{fmt(taxable)}</Text>
                {isSingle ? (
                  <>
                    <Text style={[s.tdText, s.colGstPct]}>{fmt(item.vat_percent || item.tax_percent)}</Text>
                    <Text style={[s.tdText, s.colGstAmt]}>{fmt(item.vat_amount)}</Text>
                  </>
                ) : isIntra ? (
                  <>
                    <Text style={[s.tdText, s.colGstPct]}>{fmt(item.cgst_percent)}</Text>
                    <Text style={[s.tdText, s.colGstAmt]}>{fmt(item.cgst_amount)}</Text>
                    <Text style={[s.tdText, s.colGstPct]}>{fmt(item.sgst_percent)}</Text>
                    <Text style={[s.tdText, s.colGstAmt]}>{fmt(item.sgst_amount)}</Text>
                  </>
                ) : (
                  <>
                    <Text style={[s.tdText, s.colGstPct]}>{fmt(item.igst_percent)}</Text>
                    <Text style={[s.tdText, s.colGstAmt]}>{fmt(item.igst_amount)}</Text>
                  </>
                )}
                <Text style={[s.tdText, s.colTotal]}>{fmt(rowTotal)}</Text>
              </View>
            )
          })}
        </View>

        {/* ── GST Summary + Totals ── */}
        <View style={s.summarySection}>
          {/* GST breakdown box */}
          <View style={s.gstBox}>
            <Text style={s.gstBoxTitle}>{taxLabel} Summary</Text>
            {isSingle ? (
              <View style={s.gstRow}>
                <Text style={s.gstLabel}>{taxLabel}</Text>
                <Text style={s.gstValue}>{currencySymbol}{fmt(summary.vatTotal)}</Text>
              </View>
            ) : isIntra ? (
              <>
                <View style={s.gstRow}>
                  <Text style={s.gstLabel}>CGST</Text>
                  <Text style={s.gstValue}>{currencySymbol}{fmt(summary.cgstTotal)}</Text>
                </View>
                <View style={s.gstRow}>
                  <Text style={s.gstLabel}>SGST</Text>
                  <Text style={s.gstValue}>{currencySymbol}{fmt(summary.sgstTotal)}</Text>
                </View>
              </>
            ) : (
              <View style={s.gstRow}>
                <Text style={s.gstLabel}>IGST</Text>
                <Text style={s.gstValue}>{currencySymbol}{fmt(summary.igstTotal)}</Text>
              </View>
            )}
            <View style={[s.gstRow, { marginTop: 4, paddingTop: 4, borderTop: `0.5 solid ${colors.border}` }]}>
              <Text style={s.gstLabel}>Total Tax</Text>
              <Text style={s.gstValue}>{currencySymbol}{fmt(summary.totalTax)}</Text>
            </View>
          </View>

          {/* Totals box */}
          <View style={s.totalsBox}>
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>Subtotal (Taxable)</Text>
              <Text style={s.totalValue}>{currencySymbol}{fmt(summary.subtotal)}</Text>
            </View>
            {summary.discountAmount > 0 && (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>
                  Discount
                  {invoice.discount_type === "PERCENT" ? ` (${invoice.discount}%)` : ""}
                </Text>
                <Text style={s.totalValue}>-{currencySymbol}{fmt(summary.discountAmount)}</Text>
              </View>
            )}
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>Total Tax</Text>
              <Text style={s.totalValue}>{currencySymbol}{fmt(summary.totalTax)}</Text>
            </View>
            <View style={s.grandTotalRow}>
              <Text style={s.grandTotalLabel}>Grand Total</Text>
              <Text style={[s.grandTotalValue, { color: palette.primary }]}>{currencySymbol}{fmt(summary.grandTotal)}</Text>
            </View>
          </View>
        </View>

        {/* ── Amount in Words ── */}
        {show.amountInWords && (
          <Text style={s.amountWords}>
            Amount in Words: {numToWords(summary.grandTotal, invoice.currency_code)}
          </Text>
        )}

        {/* ── Statutory Tax Exemption Notice Banner ── */}
        {isTaxExempt && (
          <View style={{ marginTop: 6, marginBottom: 6, padding: 6, backgroundColor: "#F0FDF4", border: "1 solid #86EFAC", borderRadius: 3 }}>
            <Text style={{ fontSize: 7.5, fontFamily: "Helvetica-Bold", color: "#166534" }}>
              STATUTORY TAX EXEMPTION APPLIED
            </Text>
            <Text style={{ fontSize: 7, color: "#15803D", marginTop: 2 }}>
              {summary.taxExemptionNotice || `Supplied under statutory tax exemption: ${taxExemptionReason || "Statutory Exemption"}${taxExemptionCertificate ? ` (Cert/Ref: ${taxExemptionCertificate})` : ""}. Tax assessed at 0.00%.`}
            </Text>
          </View>
        )}

        {/* ── HSN Summary Table (Indian GST only) ── */}
        {isIndia && show.taxSummary && (
        <View style={s.hsnTable}>
          <Text style={[s.gstBoxTitle, { marginBottom: 4 }]}>HSN/SAC Summary</Text>
          <View style={s.hsnHeader}>
            <Text style={[s.hsnCol, s.hsnColHsn, { paddingLeft: 4 }]}>HSN/SAC</Text>
            <Text style={[s.hsnCol, s.hsnColTaxable]}>Taxable Value</Text>
            {isIntra ? (
              <>
                <Text style={[s.hsnCol, s.hsnColAmt]}>CGST</Text>
                <Text style={[s.hsnCol, s.hsnColAmt]}>SGST</Text>
              </>
            ) : (
              <Text style={[s.hsnCol, s.hsnColAmt]}>IGST</Text>
            )}
            <Text style={[s.hsnCol, s.hsnColTotal, { paddingRight: 4 }]}>Total Tax</Text>
          </View>
          {hsnSummaryList.map((h, i) => (
            <View key={i} style={s.hsnRow}>
              <Text style={[s.hsnCol, s.hsnColHsn, { paddingLeft: 4 }]}>{h.hsnSac}</Text>
              <Text style={[s.hsnCol, s.hsnColTaxable]}>{currencySymbol}{fmt(h.taxableAmount)}</Text>
              {isIntra ? (
                <>
                  <Text style={[s.hsnCol, s.hsnColAmt]}>{currencySymbol}{fmt(h.cgstAmount)}</Text>
                  <Text style={[s.hsnCol, s.hsnColAmt]}>{currencySymbol}{fmt(h.sgstAmount)}</Text>
                </>
              ) : (
                <Text style={[s.hsnCol, s.hsnColAmt]}>{currencySymbol}{fmt(h.igstAmount)}</Text>
              )}
              <Text style={[s.hsnCol, s.hsnColTotal, { paddingRight: 4 }]}>{currencySymbol}{fmt(h.totalTaxAmount)}</Text>
            </View>
          ))}
        </View>
        )}

        {/* ── Bottom Section: Left (Bank, Notes, Declaration, T&C) + Right (Authorized Signatory) ── */}
        <View style={s.bottomLayout}>
          {/* Left Column */}
          <View style={s.bottomLeftCol}>
            {/* Bank Details */}
            {show.bankDetails && hasBank && (
              <View style={s.bankDetailsBox}>
                <Text style={s.gstBoxTitle}>Bank Details for Payment</Text>
                <View style={s.bankRow}>
                  <Text style={s.bankLabel}>Bank Name:</Text>
                  <Text style={s.bankValue}>{bank.bank_name}</Text>
                </View>
                <View style={s.bankRow}>
                  <Text style={s.bankLabel}>Account No:</Text>
                  <Text style={s.bankValue}>{bank.account_number}</Text>
                </View>
                <View style={s.bankRow}>
                  <Text style={s.bankLabel}>IFSC Code:</Text>
                  <Text style={s.bankValue}>{bank.ifsc_code}</Text>
                </View>
                {bank.branch_name && (
                  <View style={s.bankRow}>
                    <Text style={s.bankLabel}>Branch:</Text>
                    <Text style={s.bankValue}>{bank.branch_name}</Text>
                  </View>
                )}
              </View>
            )}

            {/* Customer Notes */}
            {show.notes && invoice.notes ? (
              <View style={{ marginTop: 4, marginBottom: 4 }}>
                <Text style={s.sectionTitle}>Notes & Remarks</Text>
                <Text style={s.sectionText}>{invoice.notes}</Text>
              </View>
            ) : null}

            {/* Statutory GST Declaration */}
            {show.declaration && invoice.declaration ? (
              <View style={s.declarationBox}>
                <Text style={s.declarationTitle}>Declaration</Text>
                <Text style={s.declarationText}>{invoice.declaration}</Text>
              </View>
            ) : null}

            {/* Terms & Conditions */}
            {show.terms && invoice.terms_and_conditions ? (
              <View style={s.termsBox}>
                <Text style={s.sectionTitle}>Terms & Conditions</Text>
                {invoice.terms_and_conditions
                  .split("\n")
                  .filter(Boolean)
                  .map((line, idx) => (
                    <Text key={idx} style={s.termLine}>
                      {line.trim()}
                    </Text>
                  ))}
              </View>
            ) : null}
          </View>

          {/* Right Column: Authorized Signatory Block */}
          <View style={s.bottomRightCol}>
            {show.signature && (
            <View style={s.signatureCard}>
              <Text style={s.signatureCompany}>For {supplierName}</Text>
              <View style={s.signatureArea}>
                {invoice.signature_url ? (
                  // eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image has no alt prop; PDFs have no alt text
                  <Image src={invoice.signature_url} style={s.signatureImage} />
                ) : (
                  <View style={s.digitalSealBox}>
                    <Text style={s.digitalSealBadge}>COMPUTER-GENERATED DOCUMENT</Text>
                    <Text style={s.digitalSealSignatory}>
                      {invoice.signatory_name || "Authorized Representative"}
                    </Text>
                    <Text style={s.digitalSealMeta}>
                      {invoice.signatory_designation || "Authorized Signatory"}
                    </Text>
                    <Text style={s.digitalSealDate}>{fmtDate(invoice.invoice_date, invoice.locale)}</Text>
                  </View>
                )}
              </View>
              <View style={s.signatoryFooter}>
                <Text style={s.signatoryDesignationText}>
                  {invoice.signatory_designation || "Authorised Signatory"}
                </Text>
              </View>
            </View>
            )}
          </View>
        </View>

        {/* The business's own footer line (Templates page) */}
        {design.footer ? (
          <Text style={{ marginTop: 10, paddingTop: 6, borderTop: `0.5 solid ${palette.border}`, fontSize: 7.5, color: colors.muted, textAlign: "center" }}>
            {design.footer}
          </Text>
        ) : null}

        {/* ── Footer ── */}
        <View style={s.footer} fixed>
          <Text style={s.footerText}>
            {isProforma
              ? "This is a Proforma Invoice / Quotation only and does not constitute an official Tax Invoice."
              : isIndia ? "This is a computer-generated tax invoice issued in accordance with applicable GST rules." : "This is a computer-generated invoice."}
          </Text>
          <Text
            style={s.footerText}
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>

      </Page>
    </Document>
  )
}
