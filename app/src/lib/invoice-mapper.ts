import type { Contact, Invoice, InvoiceItem, Tenant } from "@prisma/client"
import { compressSerials } from "@/lib/rental-period"
import { dueDateFor, parsePaymentTerms, paymentTermsName } from "@/lib/payment-terms"
import { COMPANY } from "@/lib/constants/company"
import { getStateNameFromCode } from "@/lib/gst-returns-engine"
import { resolveTaxRegime } from "@/lib/tax-jurisdiction"
import { encodeZatcaTlv } from "@/lib/ksa-zatca-engine"
import { parseInvoiceDesign } from "@/lib/invoice-design"
import type {
  InvoiceAddress,
  InvoiceDB,
  InvoiceLegalIds,
  InvoiceStatus,
  InvoiceTemplateId,
  InvoiceTypeEnum,
  TenantDB,
} from "@/app/actions/sales/invoices"

/* ── Helper: Map Prisma Model to InvoiceDB ── */
/** An invoice row with whichever relations the caller loaded */
export type InvoiceWithRelations = Invoice & {
  salesperson?: { fullName: string | null; email: string } | null
  items?: (InvoiceItem & { product?: { unit?: string | null } | null })[]
  contact?: (Pick<Contact, "displayName" | "email" | "taxNumber"> & {
    vatNumberKsa?: string | null
    trn?: string | null
    phone?: string | null
    billingAddress?: unknown
    shippingAddress?: unknown
    crNumber?: string | null
  }) | null
  tenant?: Tenant | null
  payments?: { amount: unknown }[]
}

/** Registration details printed on invoices (only these text keys) */
function legalIdsOf(raw: unknown): InvoiceLegalIds | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const pick = (k: string) => (typeof r[k] === "string" && (r[k] as string).trim() ? (r[k] as string).trim() : undefined)
  const out: InvoiceLegalIds = { msme_udyam: pick("msme_udyam"), cr_number: pick("cr_number"), name_ar: pick("name_ar"), address_ar: pick("address_ar") }
  return out.msme_udyam || out.cr_number || out.name_ar || out.address_ar ? out : null
}

/** An address JSON as stored, with only its text parts kept */
function addressOf(raw: unknown): InvoiceAddress | null {
  if (!raw || typeof raw !== "object") return null
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === "string" && v.trim()) out[k] = v.trim()
  return Object.keys(out).length ? (out as InvoiceAddress) : null
}

/** Payment terms as printed: the saved terms while they still match the dates, else worked out from the two dates */
export function paymentTermsLabel(invoiceDate: Date | null | undefined, dueDate: Date | null | undefined, saved?: string | null): string {
  if (!invoiceDate || !dueDate) return paymentTermsName("DUE_ON_RECEIPT")
  const terms = parsePaymentTerms(saved)
  if (terms && terms !== "CUSTOM" && dueDateFor(terms, new Date(invoiceDate).toISOString().slice(0, 10)) === new Date(dueDate).toISOString().slice(0, 10)) {
    return paymentTermsName(terms)
  }
  const days = Math.round((new Date(dueDate).getTime() - new Date(invoiceDate).getTime()) / 86_400_000)
  if (days <= 0) return paymentTermsName("DUE_ON_RECEIPT")
  return [15, 30, 45, 60, 90].includes(days) ? `Net ${days}` : "Custom"
}

/** The live (not cancelled) e-way bill draft saved for this invoice in the business's settings */
function ewayBillNoFor(inv: InvoiceWithRelations): string | undefined {
  const bills = (inv.tenant?.settings as { ewayBills?: { invoiceId?: string; ewayBillNo?: string; status?: string }[] } | null)?.ewayBills
  if (!Array.isArray(bills)) return undefined
  return bills.find((b) => b.invoiceId === inv.id && b.status !== "CANCELLED")?.ewayBillNo
}

export function mapPrismaInvoiceToDB(inv: InvoiceWithRelations): InvoiceDB & { tenants?: TenantDB } {
  const billTo = ((inv.billTo as Record<string, unknown> | null) || {}) as Record<string, string | undefined>
  const tenantSettings = ((inv.tenant?.settings as Record<string, unknown> | null) || {}) as Record<string, string | undefined>
  // A GSTIN starts with the 2-digit state code, so it gives the state when Settings has none
  const supplierGstin: string =
    tenantSettings.gstin || tenantSettings.vat_number || tenantSettings.ksa_vat_number || tenantSettings.trn ||
    tenantSettings.uk_vrn || tenantSettings.vrn || tenantSettings.abn || tenantSettings.ein || tenantSettings.tax_id ||
    COMPANY.gstin || ""
  const design = parseInvoiceDesign((inv.tenant?.settings as Record<string, unknown> | null)?.invoice_design)
  const regime = resolveTaxRegime(inv.tenant?.countryCode, tenantSettings as { tax?: never }, inv.currencyCode)
  const gstinStateCode = regime.mode === "IN_GST" && /^\d{2}/.test(supplierGstin) ? supplierGstin.slice(0, 2) : ""
  const supplierState = tenantSettings.state || COMPANY.state || (gstinStateCode ? getStateNameFromCode(gstinStateCode) : "")
  const placeOfSupply = inv.placeOfSupply || ""
  // The saved tax lines are the truth (they were posted to the ledger); the states only decide
  // when nothing was charged
  const items = (inv.items || []) as { cgstAmount?: unknown; sgstAmount?: unknown; igstAmount?: unknown }[]
  const charged = (k: "cgstAmount" | "sgstAmount" | "igstAmount") => items.some((it) => Number(it[k] || 0) > 0)
  const isInter = charged("igstAmount")
    ? true
    : charged("cgstAmount") || charged("sgstAmount")
      ? false
      : !!placeOfSupply && !!supplierState && placeOfSupply.trim().toLowerCase() !== supplierState.trim().toLowerCase()
  const supplyType = regime.mode === "SINGLE" ? "single" : isInter ? "inter" : "intra"

  // KSA ZATCA phase 1: seller name, VAT number, timestamp, total with VAT, VAT total
  let zatcaTlv: string | null = null
  if (regime.requiresZatcaQr && inv.type !== "PROFORMA" && supplierGstin) {
    zatcaTlv = encodeZatcaTlv({
      sellerName: inv.tenant?.name || "",
      vatNumber: supplierGstin,
      invoiceTimestamp: new Date(inv.invoiceDate || inv.createdAt || Date.now()).toISOString().replace(/\.\d{3}Z$/, "Z"),
      invoiceTotal: Number(inv.total || 0).toFixed(2),
      vatTotal: Number(inv.taxAmount || 0).toFixed(2),
    })
  }

  return {
    id: inv.id,
    invoice_number: inv.invoiceNumber,
    type: (inv.type as InvoiceTypeEnum) || "TAX_INVOICE",
    kind: inv.kind ?? "STANDARD",
    rental_from: inv.rentalFrom ? new Date(inv.rentalFrom).toISOString() : null,
    rental_to: inv.rentalTo ? new Date(inv.rentalTo).toISOString() : null,
    customer_name: billTo.name || inv.contact?.displayName || "Customer",
    customer_email: billTo.email || inv.contact?.email || "",
    customer_gstin: billTo.gstin || inv.contact?.vatNumberKsa || inv.contact?.trn || inv.contact?.taxNumber || "",
    customer_phone: billTo.phone || inv.contact?.phone || "",
    customer_billing_address: addressOf(inv.contact?.billingAddress),
    customer_shipping_address: addressOf(inv.contact?.shippingAddress),
    customer_cr_number: inv.contact?.crNumber || "",
    quotation_number: billTo.quotationNumber || "",
    payment_terms: paymentTermsLabel(inv.invoiceDate, inv.dueDate, inv.paymentTerms),
    payment_terms_code: parsePaymentTerms(inv.paymentTerms),
    salesperson_id: inv.salespersonId,
    salesperson_name: inv.salesperson ? inv.salesperson.fullName?.trim() || "Unnamed member" : null,
    amount_paid: inv.payments ? Math.round(inv.payments.reduce((sum, p) => sum + Number(p.amount || 0), 0) * 100) / 100 : undefined,
    eway_bill_no: ewayBillNoFor(inv) || billTo.ewayBillNo || "",
    invoice_date: inv.invoiceDate ? new Date(inv.invoiceDate).toISOString() : new Date().toISOString(),
    valid_until: inv.dueDate ? new Date(inv.dueDate).toISOString() : null,
    reference: billTo.reference || "",
    status: inv.status as InvoiceStatus,
    discount: Number(inv.discount || 0),
    discount_type: "FIXED",
    subtotal: Number(inv.subtotal || 0),
    tax_amount: Number(inv.taxAmount || 0),
    total: Number(inv.total || 0),
    notes: inv.notes || "",
    terms_and_conditions: inv.terms || "",
    declaration: billTo.declaration || "We declare that this invoice shows the actual price of the goods or services described and that all particulars are true and correct.",
    signatory_name: billTo.signatoryName || tenantSettings.signatory_name || "Authorized Representative",
    signatory_designation: billTo.signatoryDesignation || tenantSettings.signatory_designation || "Authorized Signatory",
    signature_url: inv.signatureUrl || tenantSettings.signature_url || null,
    supplier_gstin: supplierGstin,
    supplier_state: supplierState,
    place_of_supply: placeOfSupply,
    supply_type: supplyType,
    country_code: regime.countryCode,
    tax_mode: regime.mode,
    tax_label: regime.taxLabel,
    tax_id_label: regime.taxIdLabel,
    invoice_title: design.title || regime.invoiceTitle,
    design,
    locale: regime.locale,
    zatca_tlv: zatcaTlv,
    pdf_url: inv.pdfUrl,
    tenant_id: inv.tenantId,
    contact_id: inv.contactId,
    currency_code: inv.currencyCode || regime.currencyCode,
    template_id: (billTo.templateId as InvoiceTemplateId) || (tenantSettings.invoice_template as InvoiceTemplateId) || "CLASSIC",
    is_tax_exempt: inv.isTaxExempt || false,
    tax_exemption_reason: inv.taxExemptionReason || null,
    tax_exemption_certificate: inv.taxExemptionCertificate || null,
    created_at: inv.createdAt ? new Date(inv.createdAt).toISOString() : new Date().toISOString(),
    updated_at: inv.updatedAt ? new Date(inv.updatedAt).toISOString() : new Date().toISOString(),
    invoice_line_items: (inv.items || []).map((li) => {
      // Lines are stored as "Product — details" (see lineDescription in invoices.ts); rental lines
      // as "Name\nperiod\nS/N: …" (rentalLineDescription), so there the first line is the name
      const { name, details } = splitLineDescription(String(li.description || "Item"), !!inv.kind && inv.kind !== "STANDARD")
      return {
      id: li.id,
      invoice_id: li.invoiceId,
      product_id: li.productId ?? null,
      product_name: name,
      // Units sold by serial print under the line (rental lines already carry theirs)
      description: li.serialNumbers?.length ? [details, `S/N: ${compressSerials(li.serialNumbers)}`].filter(Boolean).join("\n") : details,
      serial_numbers: li.serialNumbers ?? [],
      qty: Number(li.quantity),
      unit_price: Number(li.unitPrice),
      discount: Number(li.discount || 0),
      discount_type: li.discountType === "FIXED" ? "FIXED" : "PERCENT",
      tax_percent:
        Number(li.cgstRate || 0) +
        Number(li.sgstRate || 0) +
        Number(li.igstRate || 0) +
        Number(li.vatRate || 0),
      hsn_sac: li.hsnSacCode || "",
      cgst_percent: Number(li.cgstRate || 0),
      sgst_percent: Number(li.sgstRate || 0),
      igst_percent: Number(li.igstRate || 0),
      cgst_amount: Number(li.cgstAmount || 0),
      sgst_amount: Number(li.sgstAmount || 0),
      igst_amount: Number(li.igstAmount || 0),
      vat_percent: Number(li.vatRate || 0),
      vat_amount: Number(li.vatAmount || 0),
      unit: li.product?.unit || undefined,
      tenant_id: inv.tenantId,
    }}),
    tenants: inv.tenant
      ? {
          id: inv.tenant.id,
          name: inv.tenant.name,
          subdomain: inv.tenant.domain,
          logo_url: inv.tenant.logoUrl,
          address: (inv.tenant.address ?? null) as TenantDB["address"],
          phone: inv.tenant.phone,
          email: inv.tenant.email,
          website: inv.tenant.website,
          fiscal_year_start: inv.tenant.fiscalYearStart || 4,
          // Only what the invoice shows: settings also hold team access, invites and saved credentials,
          // and invoices reach the browser
          settings: {
            bank_details: (inv.tenant.settings as Record<string, unknown> | null)?.bank_details ?? null,
            legal_ids: legalIdsOf((inv.tenant.settings as Record<string, unknown> | null)?.legal_ids),
          },
        }
      : undefined,
  }
}

/** A stored line's name and details: "Name — details", or for rental lines "Name\nperiod\nS/N: …" */
export function splitLineDescription(text: string, rental: boolean): { name: string; details: string } {
  const sep = rental ? "\n" : " — "
  const at = text.indexOf(sep)
  return at > 0 ? { name: text.slice(0, at), details: text.slice(at + sep.length) } : { name: text, details: "" }
}
