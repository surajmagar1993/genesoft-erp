/**
 * gst-engine.ts
 * Pure TypeScript GST calculation logic — no external dependencies.
 * Covers Indian GST: CGST + SGST (intra-state) and IGST (inter-state).
 */

// ── Indian States & UTs ──────────────────────────────────────────────────────
export const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const

export type IndianState = (typeof INDIAN_STATES)[number] | ""

// ── Standard GST Rates ───────────────────────────────────────────────────────
export const GST_RATES = [0, 5, 12, 18, 28] as const
export type GstRate = (typeof GST_RATES)[number]

// ── Supply Type ──────────────────────────────────────────────────────────────
/**
 * intra / inter: Indian GST (CGST+SGST within a state, IGST between states).
 * single: every other country's one-line VAT / GST / sales tax.
 */
export type SupplyType = "intra" | "inter" | "single"

/**
 * Determine supply type from supplier state and place of supply.
 * If either is empty, defaults to "intra" (conservative).
 */
export function getSupplyType(
  supplierState: string,
  placeOfSupply: string
): SupplyType {
  if (!supplierState || !placeOfSupply) return "intra"
  return supplierState.trim().toLowerCase() === placeOfSupply.trim().toLowerCase()
    ? "intra"
    : "inter"
}

/** Supply type for a business: "single" outside India, otherwise by state. */
export function getSupplyTypeForRegime(
  mode: "IN_GST" | "SINGLE",
  supplierState: string,
  placeOfSupply: string
): SupplyType {
  return mode === "SINGLE" ? "single" : getSupplyType(supplierState, placeOfSupply)
}

// ── GST Split ────────────────────────────────────────────────────────────────
export interface GstSplit {
  cgstPercent: number // intra only
  sgstPercent: number // intra only
  igstPercent: number // inter only
  vatPercent: number // single only
}

/**
 * Compute CGST/SGST/IGST percentages from a given GST rate and supply type.
 * Intra: half goes to CGST, half to SGST.
 * Inter: full rate goes to IGST.
 */
export function computeGstSplit(
  gstRate: number,
  supplyType: SupplyType
): GstSplit {
  if (supplyType === "single") {
    return { cgstPercent: 0, sgstPercent: 0, igstPercent: 0, vatPercent: gstRate }
  }
  if (supplyType === "intra") {
    const half = gstRate / 2
    return { cgstPercent: half, sgstPercent: half, igstPercent: 0, vatPercent: 0 }
  }
  return { cgstPercent: 0, sgstPercent: 0, igstPercent: gstRate, vatPercent: 0 }
}

/**
 * Rounds money to 2 decimals, half up. `toFixed(2)` rounds 47.925 down to
 * 47.92 because the float is 47.92499…; trimming to 15 significant digits
 * first removes that error (exact for every amount a Decimal(15,2) column holds).
 */
export function roundMoney(n: number): number {
  if (!Number.isFinite(n)) return 0
  const cents = Number((n * 100).toPrecision(15))
  return (Math.sign(cents) * Math.round(Math.abs(cents))) / 100 || 0
}

// ── Line Item Tax Amounts ────────────────────────────────────────────────────
export interface LineItemGst extends GstSplit {
  taxableAmount: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  vatAmount: number
  totalTaxAmount: number
  lineTotal: number // taxable + total tax
}

export type DiscountKind = "PERCENT" | "FIXED"

/**
 * What a line's own discount takes off qty × price: a percentage (capped at 100%) or a
 * fixed amount (never more than the line). Zero, negative or missing = nothing.
 */
export function lineDiscountAmount(qty: number, unitPrice: number, discount: number = 0, discountType: DiscountKind = "PERCENT"): number {
  const gross = qty * unitPrice
  const d = Number(discount) || 0
  if (!(gross > 0) || !(d > 0)) return 0
  return roundMoney(discountType === "FIXED" ? Math.min(d, gross) : (gross * Math.min(d, 100)) / 100)
}

/** A line's value after its own discount, before the document discount and tax */
export function lineNetAmount(qty: number, unitPrice: number, discount: number = 0, discountType: DiscountKind = "PERCENT"): number {
  return roundMoney(qty * unitPrice - lineDiscountAmount(qty, unitPrice, discount, discountType))
}

/** A line as the totals see it; `discount`/`discountType` are its own discount */
export interface PricedLine {
  qty: number
  unitPrice: number
  discount?: number
  discountType?: DiscountKind
}

/**
 * The share of every line that a document-level discount takes off (0 to 1).
 * A discount is never negative and never more than the lines add up to.
 */
export function invoiceDiscountFraction(
  lineItems: PricedLine[],
  discount: number,
  discountType: "PERCENT" | "FIXED"
): number {
  // After each line's own discount: the document discount is shared over what the lines come to
  const subtotal = lineItems.reduce((sum, l) => sum + lineNetAmount(l.qty, l.unitPrice, l.discount, l.discountType), 0)
  if (!(subtotal > 0) || !Number.isFinite(discount) || discount <= 0) return 0
  if (discountType === "PERCENT") return Math.min(discount, 100) / 100
  return Math.min(discount, subtotal) / subtotal
}

/**
 * Compute all GST amounts for a single line item. Tax is charged on the value
 * after the line's own discount and the document's discount (`discountFraction`,
 * from invoiceDiscountFraction); `taxableAmount` is the line's value after its own
 * discount but before the document's, so the document reads: lines, less discount, plus tax.
 */
export function computeLineItemGst(
  qty: number,
  unitPrice: number,
  gstRate: number,
  supplyType: SupplyType,
  discountFraction: number = 0,
  lineDiscount: number = 0,
  lineDiscountType: DiscountKind = "PERCENT"
): LineItemGst {
  const taxableAmount = lineNetAmount(qty, unitPrice, lineDiscount, lineDiscountType)
  const taxBase = taxableAmount * (1 - Math.min(Math.max(discountFraction, 0), 1))
  const split = computeGstSplit(gstRate, supplyType)

  const cgstAmount = roundMoney((taxBase * split.cgstPercent) / 100)
  const sgstAmount = roundMoney((taxBase * split.sgstPercent) / 100)
  const igstAmount = roundMoney((taxBase * split.igstPercent) / 100)
  const vatAmount = roundMoney((taxBase * split.vatPercent) / 100)
  const totalTaxAmount = roundMoney(cgstAmount + sgstAmount + igstAmount + vatAmount)

  return {
    ...split,
    taxableAmount: roundMoney(taxableAmount),
    cgstAmount,
    sgstAmount,
    igstAmount,
    vatAmount,
    totalTaxAmount,
    lineTotal: roundMoney(taxableAmount + totalTaxAmount),
  }
}

// ── Tax Exemption Definitions ────────────────────────────────────────────────
export const TAX_EXEMPTION_REASONS = [
  { id: "SEZ_DEVELOPER", label: "Special Economic Zone (SEZ) Unit / Developer", defaultNote: "Supplied to SEZ unit/developer under authorized Letter of Undertaking (LUT) without payment of integrated tax." },
  { id: "GOVERNMENT_BODY", label: "Government Authority / Local Body", defaultNote: "Statutory supply to government body exempted under central/state notification." },
  { id: "EXPORT_ZERO_RATED", label: "Export of Goods/Services (Zero-Rated)", defaultNote: "Zero-rated export supply made under LUT / bond without payment of tax." },
  { id: "CHARITABLE_TRUST", label: "Registered Charitable / Non-Profit Institution", defaultNote: "Services by an entity registered under statutory non-profit/charity provisions." },
  { id: "RESELLER_CERTIFICATE", label: "Reseller / Wholesale Exemption Certificate", defaultNote: "Purchase for resale under valid statutory resale exemption certificate." },
  { id: "DIPLOMATIC_MISSION", label: "Diplomatic Mission / UN Consular Entity", defaultNote: "Supply to United Nations/Consulate entitled to exemption under international protocol." },
  { id: "AGRICULTURAL_BASIC", label: "Essential Agricultural / Healthcare Commodity", defaultNote: "Exempt supply of unprocessed produce/essential healthcare listed in nil-rated schedule." },
  { id: "OTHER", label: "Other Statutory Exemption", defaultNote: "Supply exempt under applicable statutory notifications." },
] as const

export type TaxExemptionReasonId = typeof TAX_EXEMPTION_REASONS[number]["id"]

// ── Invoice-Level GST Summary ────────────────────────────────────────────────
export interface InvoiceGstSummary {
  subtotal: number
  cgstTotal: number
  sgstTotal: number
  igstTotal: number
  vatTotal: number
  totalTax: number
  discountAmount: number
  grandTotal: number
  supplyType: SupplyType
  isTaxExempt?: boolean
  taxExemptionReason?: string
  taxExemptionCertificate?: string
  taxExemptionNotice?: string
  exemptSubtotal?: number
}

export interface SummaryLineItem extends PricedLine {
  gstRate: number
  isExempt?: boolean
}

/**
 * Compute invoice-level GST totals from all line items.
 */
export function computeInvoiceGstSummary(
  lineItems: SummaryLineItem[],
  supplyType: SupplyType,
  discount: number,
  discountType: "PERCENT" | "FIXED",
  options?: {
    isTaxExempt?: boolean
    taxExemptionReason?: string
    taxExemptionCertificate?: string
  }
): InvoiceGstSummary {
  let subtotal = 0
  let cgstTotal = 0
  let sgstTotal = 0
  let igstTotal = 0
  let vatTotal = 0
  let exemptSubtotal = 0

  const invoiceIsExempt = Boolean(options?.isTaxExempt)
  // The discount comes off before tax: tax is charged on what the customer actually pays for the goods
  const discountFraction = invoiceDiscountFraction(lineItems, discount, discountType)

  for (const item of lineItems) {
    const itemIsExempt = invoiceIsExempt || Boolean(item.isExempt)
    const effectiveRate = itemIsExempt ? 0 : item.gstRate
    const gst = computeLineItemGst(item.qty, item.unitPrice, effectiveRate, supplyType, discountFraction, item.discount, item.discountType)
    subtotal += gst.taxableAmount
    if (itemIsExempt) {
      exemptSubtotal += gst.taxableAmount
    } else {
      cgstTotal += gst.cgstAmount
      sgstTotal += gst.sgstAmount
      igstTotal += gst.igstAmount
      vatTotal += gst.vatAmount
    }
  }

  const discountAmount = roundMoney(subtotal * discountFraction)

  const totalTax = roundMoney(cgstTotal + sgstTotal + igstTotal + vatTotal)
  const grandTotal = roundMoney(subtotal - discountAmount + totalTax)

  let taxExemptionNotice: string | undefined
  if (invoiceIsExempt) {
    const matched = TAX_EXEMPTION_REASONS.find(r => r.id === options?.taxExemptionReason)
    const reasonText = matched ? matched.label : (options?.taxExemptionReason || "Statutory Exemption")
    const certText = options?.taxExemptionCertificate ? ` (Cert/Ref: ${options.taxExemptionCertificate})` : ""
    taxExemptionNotice = `Tax Exemption Applied: ${reasonText}${certText}. Assessed Tax Rate: 0.00%.`
  }

  return {
    subtotal: roundMoney(subtotal),
    cgstTotal: roundMoney(cgstTotal),
    sgstTotal: roundMoney(sgstTotal),
    igstTotal: roundMoney(igstTotal),
    vatTotal: roundMoney(vatTotal),
    totalTax,
    discountAmount,
    grandTotal,
    supplyType,
    isTaxExempt: invoiceIsExempt,
    taxExemptionReason: options?.taxExemptionReason,
    taxExemptionCertificate: options?.taxExemptionCertificate,
    taxExemptionNotice,
    exemptSubtotal: roundMoney(exemptSubtotal),
  }
}

// ── HSN Summary ──────────────────────────────────────────────────────────────
export interface HsnSummaryItem {
  hsnSac: string
  taxableAmount: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  totalTaxAmount: number
}

export interface HsnSummaryLineItem extends SummaryLineItem {
  hsnSac?: string | null
}

export function computeHsnSummary(
  lineItems: HsnSummaryLineItem[],
  supplyType: SupplyType,
  /** From invoiceDiscountFraction: the summary shows the value tax was charged on */
  discountFraction: number = 0
): HsnSummaryItem[] {
  const map = new Map<string, HsnSummaryItem>()

  for (const item of lineItems) {
    const hsn = item.hsnSac || "Unspecified"
    const effectiveRate = item.isExempt ? 0 : item.gstRate
    const gross = computeLineItemGst(item.qty, item.unitPrice, effectiveRate, supplyType, discountFraction, item.discount, item.discountType)
    const gst = { ...gross, taxableAmount: roundMoney(gross.taxableAmount * (1 - discountFraction)) }

    const existing = map.get(hsn)
    if (existing) {
      existing.taxableAmount = roundMoney(existing.taxableAmount + gst.taxableAmount)
      existing.cgstAmount = roundMoney(existing.cgstAmount + gst.cgstAmount)
      existing.sgstAmount = roundMoney(existing.sgstAmount + gst.sgstAmount)
      existing.igstAmount = roundMoney(existing.igstAmount + gst.igstAmount)
      existing.totalTaxAmount = roundMoney(existing.totalTaxAmount + gst.totalTaxAmount)
    } else {
      map.set(hsn, {
        hsnSac: hsn,
        taxableAmount: gst.taxableAmount,
        cgstAmount: gst.cgstAmount,
        sgstAmount: gst.sgstAmount,
        igstAmount: gst.igstAmount,
        totalTaxAmount: gst.totalTaxAmount,
      })
    }
  }

  return Array.from(map.values())
}

// ── GSTIN Validator ──────────────────────────────────────────────────────────
/**
 * Basic GSTIN format validation: 15 chars, pattern 22ABCDE1234F1Z5
 */
export function isValidGstin(gstin: string): boolean {
  if (!gstin) return true // optional field — empty is valid
  const pattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/
  return pattern.test(gstin.toUpperCase())
}
