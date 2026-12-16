"use server"

import { assertOpenPeriod } from "@/lib/period-lock"
import { releaseCreditUses } from "@/lib/credit-uses"
import { emailAttachmentsFor, removeDocumentAttachments } from "@/lib/attachments-server"
import { assertSalesperson } from "@/lib/salesperson"
import { parsePaymentTerms } from "@/lib/payment-terms"
import { actionErrorMessage } from "@/lib/safe-action"
import { isOwnStorageUrl } from "@/lib/storage"
import { patchTenantSettings } from "@/lib/tenant-settings-lock"
import type { InvoiceStatus as DbInvoiceStatus, InvoiceType, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getTenantAdminId, getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { fireWorkflowEvent } from "@/lib/workflow-engine"
import { revalidatePath } from "next/cache"
import { Resend } from "resend"
import { emailDetailsTable, wrapBusinessEmailHtml } from "@/lib/email-template-engine"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"
import { COMPANY } from "@/lib/constants/company"
import { computeInvoiceGstSummary, invoiceDiscountFraction, roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { dueBucket, type DueBucket, type InvoiceDueSummary } from "@/lib/invoice-due-summary"
import { documentDateError, documentDiscountError, documentLinesError, resolveInvoiceStatus } from "@/lib/invoice-input"
import { formatCurrency, errorMessage, isRecordId } from "@/lib/utils"
import { cleanTaxRate, getTenantTaxContext, invoiceItemTaxColumns, supplyTypeFor } from "@/lib/tenant-tax"
import { recordContactTransaction } from "@/lib/contact-ledger"
import { mapPrismaInvoiceToDB } from "@/lib/invoice-mapper"
import { syncLedgerIn } from "@/lib/ledger"
import { syncInvoiceStock } from "@/lib/stock"
import { cleanSerial, MAX_SERIALS_PER_CHANGE } from "@/lib/serials"
import { auNumberForInvoiceDate, nextInvoiceNumber } from "@/lib/invoice-number"
import { planLimitError } from "@/lib/plan-limits"
import { assertCreditLimit } from "@/lib/credit-limit"
import { issueRentalInvoice } from "@/lib/rental-invoices"
import { logTenantAudit } from "@/lib/tenant-audit"
import { reportCaught } from "@/lib/error-reporting"
import { invoiceDesignProblem, parseInvoiceDesign, type InvoiceDesign } from "@/lib/invoice-design"
import { safeAction } from "@/lib/safe-action"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "sales" as const

/* ── Types ── */
export type InvoiceStatus = "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CANCELLED"
export type InvoiceTypeEnum = "TAX_INVOICE" | "PROFORMA" | "CREDIT_NOTE" | "DEBIT_NOTE"
export type InvoiceTemplateId = "MODERN" | "CLASSIC" | "MINIMALIST" | "COMPACT" | "CREATIVE"
const TEMPLATE_IDS: readonly string[] = ["MODERN", "CLASSIC", "MINIMALIST", "COMPACT", "CREATIVE"]

export interface InvoiceLineItemDB {
  id: string
  invoice_id: string
  product_id?: string | null
  product_name: string
  description: string
  /** Items with serial numbers: the units this line sells (also printed in description) */
  serial_numbers?: string[]
  qty: number
  unit_price: number
  tax_percent: number  // legacy — kept for backwards-compat
  /** The line's own discount as entered (lineNetAmount gives the line's value after it) */
  discount?: number
  discount_type?: "PERCENT" | "FIXED"
  hsn_sac: string
  cgst_percent: number
  sgst_percent: number
  igst_percent: number
  cgst_amount: number
  sgst_amount: number
  igst_amount: number
  vat_percent?: number
  vat_amount?: number
  is_exempt?: boolean
  /** Unit of measure, from the product (e.g. Nos, Kg) */
  unit?: string
  tenant_id: string
}

/** An address as stored on a customer or the business; the Saudi national-address parts are optional */
export interface InvoiceAddress {
  street?: string
  city?: string
  state?: string
  zip?: string
  postalCode?: string
  country?: string
  buildingNo?: string
  district?: string
  additionalNo?: string
}

/** The business's registration details printed on invoices (Settings → Company profile) */
export interface InvoiceLegalIds {
  /** India: MSME / Udyam registration number */
  msme_udyam?: string
  /** Saudi Arabia: commercial registration (CR) number */
  cr_number?: string
  /** Saudi Arabia: the business's name in Arabic */
  name_ar?: string
  /** Saudi Arabia: the business's address in Arabic, one line per row (printed under the Arabic name) */
  address_ar?: string
}

export interface TenantDB {
  id: string
  name: string
  subdomain: string | null
  logo_url: string | null
  /** Stored JSON: street, city, state, pincode/zip, country */
  address: { street?: string; city?: string; state?: string; pincode?: string; zip?: string; country?: string; [key: string]: unknown } | null
  phone: string | null
  email: string | null
  website: string | null
  fiscal_year_start: number
  settings: Record<string, unknown> | null
}

export interface InvoiceDB {
  id: string
  invoice_number: string
  type: InvoiceTypeEnum
  customer_name: string
  customer_email: string
  customer_gstin?: string
  customer_phone?: string
  customer_billing_address?: InvoiceAddress | null
  customer_shipping_address?: InvoiceAddress | null
  /** Saudi Arabia: the customer's commercial registration number */
  customer_cr_number?: string
  /** The quotation this invoice follows, if any */
  quotation_number?: string
  /** Payment terms worked out from the invoice and due dates (Due on receipt, Net 30, Custom) */
  payment_terms?: string
  /** The terms chosen on the form (PaymentTerms code), null when none was saved */
  payment_terms_code?: string | null
  /** Team member credited with the sale */
  salesperson_id?: string | null
  salesperson_name?: string | null
  /** Payments recorded against this invoice so far (when the caller loaded them) */
  amount_paid?: number
  /** Draft e-way bill number for this invoice, if one was made */
  eway_bill_no?: string
  invoice_date: string
  valid_until: string | null
  reference: string
  status: InvoiceStatus
  discount: number
  discount_type: "PERCENT" | "FIXED"
  /** Saved totals (worked out on the server when the invoice is saved) */
  subtotal?: number
  tax_amount?: number
  total?: number
  notes: string
  terms_and_conditions: string
  declaration?: string
  signatory_name?: string
  signatory_designation?: string
  signature_url?: string | null
  // GST fields
  supplier_gstin: string
  supplier_state: string
  place_of_supply: string
  supply_type: "intra" | "inter" | "single"
  pdf_url?: string | null
  tenant_id: string
  contact_id: string
  currency_code: string
  template_id?: InvoiceTemplateId
  /** The business's invoice look (Templates page) */
  design?: InvoiceDesign
  // Tax Exemption
  is_tax_exempt?: boolean
  tax_exemption_reason?: string | null
  tax_exemption_certificate?: string | null
  created_at: string
  updated_at: string
  invoice_line_items?: InvoiceLineItemDB[]
  tenants?: TenantDB
  // Country tax setup (from the business's country and Settings)
  /** STANDARD, or RENTAL / RENTAL_CHARGES for rental invoices (changed in Rentals, not here) */
  kind?: "STANDARD" | "RENTAL" | "RENTAL_CHARGES"
  /** A rental invoice's period (UTC midnight) */
  rental_from?: string | null
  rental_to?: string | null
  /** "quote" / "order" when a quotation or sales order is shown in the invoice layout (src/lib/quote-view.ts) */
  doc_kind?: "invoice" | "quote" | "order" | "credit_note"
  /** The business's country (ISO code), which picks the invoice layout */
  country_code?: string
  tax_mode?: "IN_GST" | "SINGLE"
  tax_label?: string
  tax_id_label?: string
  invoice_title?: string
  locale?: string
  /** KSA ZATCA phase 1 QR payload (TLV, base64) */
  zatca_tlv?: string | null
}

/* ── Read All ── */
export async function getInvoices(
  page: number = 1,
  limit: number = 10,
  filters?: { status?: string; statuses?: string[]; overdue?: boolean; type?: InvoiceTypeEnum; search?: string; kinds?: ("STANDARD" | "RENTAL" | "RENTAL_CHARGES")[]; ids?: string[]; notIds?: string[] }
) {
  const tenantId = await getTenantId(MODULE)
  const offset = (page - 1) * limit

  const whereClause: Prisma.InvoiceWhereInput = { tenantId }

  if (filters?.status) {
    whereClause.status = filters.status as DbInvoiceStatus
  } else if (filters?.statuses?.length) {
    whereClause.status = { in: filters.statuses as DbInvoiceStatus[] }
  }
  // Past its due date (the saved views pair this with the unpaid statuses)
  if (filters?.overdue) {
    const today = new Date()
    whereClause.dueDate = { lt: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) }
  }
  if (filters?.type) {
    whereClause.type = filters.type
  }
  if (filters?.kinds?.length) whereClause.kind = { in: filters.kinds }
  if (filters?.ids || filters?.notIds) whereClause.id = { ...(filters.ids ? { in: filters.ids } : {}), ...(filters.notIds ? { notIn: filters.notIds } : {}) }
  if (filters?.search) {
    whereClause.OR = [
      { invoiceNumber: { contains: filters.search, mode: "insensitive" } },
      { contact: { displayName: { contains: filters.search, mode: "insensitive" } } },
    ]
  }

  try {
    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where: whereClause,
        include: {
          items: true,
          contact: true,
          tenant: true,
          // Balance due in the list rows
          payments: { where: { tenantId }, select: { amount: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
      }),
      prisma.invoice.count({ where: whereClause }),
    ])

    return {
      data: invoices.map(mapPrismaInvoiceToDB),
      total,
    }
  } catch (error) {
    // Shown to the user as an empty list: make sure the fault reaches System Logs
    await reportCaught(error, "getInvoices")
    return { data: [], total: 0 }
  }
}

/** The invoices list's summary strip: balances still owed (after payments), overdue / due today / due within 30 days */
export async function getInvoiceDueSummary(): Promise<InvoiceDueSummary> {
  const tenantId = await getTenantId(MODULE)
  const today = new Date()
  try {
    const [tenant, unpaid] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
      // Proformas aren't owed; invoices due more than 30 days out don't count
      prisma.invoice.findMany({
        where: { tenantId, type: { not: "PROFORMA" }, status: { in: ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"] }, dueDate: { lte: new Date(today.getTime() + 31 * 86_400_000) } },
        select: { dueDate: true, total: true, currencyCode: true, exchangeRate: true, payments: { where: { tenantId }, select: { amount: true } } },
      }),
    ])
    const base = tenant?.currencyCode ?? ""
    const sums: Record<DueBucket, number | null> = { overdue: 0, today: 0, soon: 0 }
    // Today's rate looked up once per currency (only for invoices without a locked rate)
    const liveRates = new Map<string, Promise<number | null>>()
    for (const inv of unpaid) {
      const bucket = dueBucket(inv.dueDate, today)
      if (!bucket || sums[bucket] === null) continue
      const due = Math.max(0, Number(inv.total) - inv.payments.reduce((s, p) => s + Number(p.amount), 0))
      if (!due) continue
      let rate: number | null
      if (inv.currencyCode === base || inv.exchangeRate != null) rate = await toBaseRate(inv.currencyCode, base, inv.exchangeRate)
      else {
        if (!liveRates.has(inv.currencyCode)) liveRates.set(inv.currencyCode, toBaseRate(inv.currencyCode, base, null))
        rate = await liveRates.get(inv.currencyCode)!
      }
      sums[bucket] = rate === null ? null : sums[bucket] + due * rate
    }
    const r = (n: number | null) => (n === null ? null : roundMoney(n))
    return { overdue: r(sums.overdue), dueToday: r(sums.today), dueSoon: r(sums.soon), currency: base }
  } catch (error) {
    // The strip shows dashes; the list still loads
    await reportCaught(error, "getInvoiceDueSummary")
    return { overdue: null, dueToday: null, dueSoon: null, currency: "" }
  }
}

/* ── Read One ── */
export async function getInvoiceById(id: string): Promise<(InvoiceDB & { tenants?: TenantDB }) | null> {
  const tenantId = await getTenantId(MODULE)

  try {
    const invoice = await prisma.invoice.findFirst({
      where: { id, tenantId },
      include: {
        items: { include: { product: { select: { unit: true } } } },
        salesperson: { select: { fullName: true, email: true } },
        contact: true,
        tenant: true,
        payments: { where: { tenantId }, select: { amount: true } },
      },
    })

    if (!invoice) return null
    return mapPrismaInvoiceToDB(invoice)
  } catch (error) {
    // Shown to the user as an empty list: make sure the fault reaches System Logs
    await reportCaught(error, "getInvoiceById")
    return null
  }
}

/* ── Get Next Invoice Number (Supports TAX_INVOICE and PROFORMA) ── */
export async function getNextInvoiceNumber(type: "TAX_INVOICE" | "PROFORMA" = "TAX_INVOICE"): Promise<string> {
  const tenantId = await getTenantId(MODULE)
  return nextInvoiceNumber(tenantId, type)
}

/* ── Create ── */
export interface CreateInvoicePayload {
  invoice_number: string
  type?: "TAX_INVOICE" | "PROFORMA"
  customer_name: string
  customer_email: string
  invoice_date: string
  valid_until: string
  /** PaymentTerms code chosen on the form */
  payment_terms?: string
  /** Team member credited with the sale (checked to be in this business) */
  salesperson_id?: string | null
  reference: string
  /** The quotation this invoice follows, printed on the invoice */
  quotation_number?: string
  status: InvoiceStatus
  discount: number
  discount_type: "PERCENT" | "FIXED"
  notes: string
  terms_and_conditions: string
  declaration?: string
  signatory_name?: string
  signatory_designation?: string
  signature_url?: string
  // GST header fields
  supplier_gstin: string
  customer_gstin: string
  supplier_state: string
  place_of_supply: string
  supply_type: "intra" | "inter" | "single"
  contact_id: string
  is_tax_exempt?: boolean
  tax_exemption_reason?: string
  tax_exemption_certificate?: string
  line_items: Array<{
    /** Catalog product (goods leave stock when the invoice is issued) */
    product_id?: string | null
    /** Serial items: the units sold; fewer than qty → the rest picked from stock when issued */
    serial_numbers?: string[]
    product_name: string
    description: string
    qty: number
    unit_price: number
    tax_percent: number
    /** The line's own discount: a % (default) or a fixed amount, before the document discount and tax */
    discount?: number
    discount_type?: "PERCENT" | "FIXED"
    hsn_sac: string
    cgst_percent: number
    sgst_percent: number
    igst_percent: number
    cgst_amount: number
    sgst_amount: number
    igst_amount: number
  }>
}



const LIVE_FOR_CREDIT = ["SENT", "VIEWED", "PARTIALLY_PAID", "PAID", "OVERDUE"]

/** An invoice line keeps one text field: "Product — details" (the mapper splits it back). */
/** A line's own discount as sent (checked by documentLinesError first) */
// Rounded to cents like the saved column, so the totals and a later recount agree
const lineDiscountOf = (li: { discount?: number }) => roundMoney(Number(li.discount) || 0)
const lineDiscountTypeOf = (li: { discount_type?: string }): "PERCENT" | "FIXED" => (li.discount_type === "FIXED" ? "FIXED" : "PERCENT")

/** Serials typed on a line: trimmed, no blanks, at most 500 */
function lineSerials(li: { serial_numbers?: unknown }): string[] {
  if (!Array.isArray(li.serial_numbers)) return []
  if (li.serial_numbers.length > MAX_SERIALS_PER_CHANGE) throw new Error(`At most ${MAX_SERIALS_PER_CHANGE} serial numbers a line`)
  return li.serial_numbers.map((x) => cleanSerial(String(x ?? ""))).filter(Boolean)
}

function lineDescription(li: { product_name?: string; description?: string }): string {
  const name = (li.product_name || "").trim()
  const details = (li.description || "").trim()
  if (name && details && details !== name) return `${name} — ${details}`
  return name || details || "Item"
}

/** Every catalog product on the lines must belong to this business. */
async function assertLineProducts(tenantId: string, lines: { product_id?: string | null }[]) {
  const ids = [...new Set(lines.map((l) => l.product_id).filter(Boolean))] as string[]
  if (ids.length && (await prisma.product.count({ where: { tenantId, id: { in: ids } } })) !== ids.length) {
    throw new Error("Product not found")
  }
}

export async function createInvoice(
  payload: CreateInvoicePayload
): Promise<{ id: string | null; error: string | null }> {
  const tenantId = await getTenantWriterId(MODULE)

  try {
    const inputError =
      documentLinesError(payload.line_items) ||
      documentDiscountError(payload.line_items, payload.discount, payload.discount_type) ||
      documentDateError(payload.invoice_date, "invoice date", false) ||
      documentDateError(payload.valid_until, "due date", false)
    if (inputError) return { id: null, error: inputError }
    await assertOpenPeriod(tenantId, payload.invoice_date || new Date())
    const resolved = resolveInvoiceStatus({ requested: payload.status, isProforma: payload.type === "PROFORMA" })
    if ("error" in resolved) return { id: null, error: resolved.error }
    payload = { ...payload, status: resolved.status as InvoiceStatus }
    // Australia: an automatic number from another financial year than the invoice date is redone for that date
    const auNumber = payload.invoice_number?.trim()
      ? await auNumberForInvoiceDate(tenantId, payload.type === "PROFORMA" ? "PROFORMA" : "TAX_INVOICE", payload.invoice_number, payload.invoice_date)
      : null
    if (auNumber) payload = { ...payload, invoice_number: auNumber }
    const numberWasGiven = Boolean(payload.invoice_number?.trim()) && !auNumber

    // No number given: the next one in the business's sequence (never a made-up one)
    if (!payload.invoice_number?.trim()) {
      payload = { ...payload, invoice_number: await nextInvoiceNumber(tenantId, payload.type === "PROFORMA" ? "PROFORMA" : "TAX_INVOICE", new Date(), payload.invoice_date || undefined) }
    }
    if (payload.contact_id && !(await prisma.contact.count({ where: { id: payload.contact_id, tenantId } }))) {
      return { id: null, error: "Customer not found" }
    }
    await assertLineProducts(tenantId, payload.line_items)
    await assertSalesperson(tenantId, payload.salesperson_id)

    const isProforma = payload.type === "PROFORMA"
    const finalType: InvoiceTypeEnum = isProforma ? "PROFORMA" : "TAX_INVOICE"

    // Auto-detect tax exemption from contact if not explicitly provided
    let isTaxExempt = Boolean(payload.is_tax_exempt)
    let taxExemptionReason = payload.tax_exemption_reason
    let taxExemptionCertificate = payload.tax_exemption_certificate

    if (payload.contact_id && !isTaxExempt) {
      try {
        const contact = await prisma.contact.findUnique({
          where: { id: payload.contact_id },
          select: { isTaxExempt: true, taxExemptionReason: true, taxExemptionCertificate: true }
        })
        if (contact?.isTaxExempt) {
          isTaxExempt = true
          taxExemptionReason = taxExemptionReason || contact.taxExemptionReason || undefined
          taxExemptionCertificate = taxExemptionCertificate || contact.taxExemptionCertificate || undefined
        }
      } catch {
                // Ignore contact lookup failure during build/offline
              }
    }

    // Compute GST summaries
    // Tax is decided on the server from the business's country and Settings
    const taxCtx = await getTenantTaxContext(tenantId)
    const supplyType = supplyTypeFor(taxCtx, payload.supplier_state, payload.place_of_supply)
    const items = payload.line_items.map((li) => ({
      qty: li.qty,
      unitPrice: li.unit_price,
      discount: lineDiscountOf(li),
      discountType: lineDiscountTypeOf(li),
      gstRate: isTaxExempt ? 0 : cleanTaxRate(li.tax_percent),
      isExempt: isTaxExempt,
    }))
    const discountFraction = invoiceDiscountFraction(items, payload.discount || 0, payload.discount_type || "PERCENT")
    const summary = computeInvoiceGstSummary(
      items,
      supplyType,
      payload.discount || 0,
      payload.discount_type || "PERCENT",
      {
        isTaxExempt,
        taxExemptionReason,
        taxExemptionCertificate,
      }
    )

    const billToPayload = {
      name: payload.customer_name,
      email: payload.customer_email,
      gstin: payload.customer_gstin,
      reference: payload.reference,
      quotationNumber: payload.quotation_number?.trim().slice(0, 60) || "",
      declaration: payload.declaration || "We declare that this invoice shows the actual price of the goods or services described and that all particulars are true and correct.",
      signatoryName: payload.signatory_name || "",
      signatoryDesignation: payload.signatory_designation || "Authorized Signatory",
      supplierGstin: payload.supplier_gstin,
      supplierState: payload.supplier_state,
    }

    // Insert Invoice and Line Items atomically
    if (!isProforma && LIVE_FOR_CREDIT.includes(payload.status)) {
      await assertCreditLimit(tenantId, payload.contact_id, summary.grandTotal)
    }

    if (!isProforma) {
      const limit = await planLimitError(tenantId, "invoicesPerMonth")
      if (limit) return { id: null, error: limit }
    }

    const createWithNumber = (tx: Prisma.TransactionClient, invoiceNumber: string) => tx.invoice.create({
      data: {
        tenantId,
        contactId: payload.contact_id,
        salespersonId: payload.salesperson_id || null,
        invoiceNumber,
        type: finalType as InvoiceType,
        status: (payload.status as DbInvoiceStatus) || "DRAFT",
        invoiceDate: new Date(payload.invoice_date || Date.now()),
        dueDate: new Date(payload.valid_until || payload.invoice_date || Date.now()), // no due date typed: due on the invoice date
        billTo: billToPayload,
        placeOfSupply: payload.place_of_supply || null,
        subtotal: summary.subtotal,
        taxAmount: summary.totalTax,
        discount: summary.discountAmount,
        total: summary.grandTotal,
        currencyCode: taxCtx.currency,
        taxSummary: summary as unknown as Prisma.InputJsonObject,
        isTaxExempt,
        taxExemptionReason: taxExemptionReason || null,
        taxExemptionCertificate: taxExemptionCertificate || null,
        paymentTerms: parsePaymentTerms(payload.payment_terms),
        notes: payload.notes || null,
        terms: payload.terms_and_conditions || null,
        signatureUrl: payload.signature_url || null,
        items: {
          create: payload.line_items.map((li) => {
            return {
              productId: li.product_id || null,
              description: lineDescription(li),
              serialNumbers: lineSerials(li),
              hsnSacCode: li.hsn_sac || null,
              quantity: li.qty,
              unitPrice: li.unit_price,
              discount: lineDiscountOf(li),
              discountType: lineDiscountTypeOf(li),
              ...invoiceItemTaxColumns(li.qty, li.unit_price, isTaxExempt ? 0 : cleanTaxRate(li.tax_percent), supplyType, discountFraction, lineDiscountOf(li), lineDiscountTypeOf(li)),
            }
          }),
        },
      },
    })

    // One transaction: the invoice, its lines, the customer's statement entry, the journal and
    // the stock movements are saved together, or not at all (nothing half-saved to repair).
    const isLive = !isProforma && payload.status !== "DRAFT" && !!payload.contact_id
    const persist = (invoiceNumber: string) => prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const created = await createWithNumber(tx, invoiceNumber)
      if (isLive) {
        await recordContactTransaction(tenantId, {
          contactId: payload.contact_id!,
          type: "INVOICE",
          amount: summary.grandTotal,
          referenceId: created.id,
          description: `Invoice ${created.invoiceNumber} created`,
          date: new Date(payload.invoice_date || Date.now()),
        }, tx)
      }
      await syncLedgerIn(tx, tenantId, { kind: "invoice", id: created.id })
      await syncInvoiceStock(tenantId, { invoiceId: created.id }, tx)
      return created
    }, { timeout: 30_000 })

    // Two people saving at once can be given the same next number: take the following one.
    // A number the user typed is never changed; they're told it's taken.
    let invoice: Awaited<ReturnType<typeof createWithNumber>> | null = null
    for (let attempt = 0; !invoice; attempt++) {
      try {
        invoice = await persist(payload.invoice_number)
      } catch (err) {
        if ((err as { code?: unknown }).code !== "P2002") throw err
        if (numberWasGiven) return { id: null, error: `Invoice number ${payload.invoice_number} is already used. Choose another number.` }
        if (attempt >= 4) throw err
        payload = { ...payload, invoice_number: await nextInvoiceNumber(tenantId, isProforma ? "PROFORMA" : "TAX_INVOICE", new Date(), payload.invoice_date || undefined) }
      }
    }

    fireWorkflowEvent(tenantId, "INVOICE_CREATED", {
      total: summary.grandTotal,
      customerName: payload.customer_name,
      status: invoice.status,
      invoiceNumber: invoice.invoiceNumber,
    }, invoice.id)

    revalidatePath("/sales/invoices")
    return { id: invoice.id, error: null }
  } catch (error) {
    return { id: null, error: await actionErrorMessage(error, "The invoice couldn't be saved. Nothing was changed; please try again.") }
  }
}

/* ── Update ── */
export interface UpdateInvoicePayload extends CreateInvoicePayload {
  id: string
}

export async function updateInvoice(
  payload: UpdateInvoicePayload
): Promise<{ error: string | null }> {
  const tenantId = await getTenantWriterId(MODULE)

  try {
    // A rental invoice's lines carry its units (serial numbers): it is changed in Rentals only
    if (await prisma.invoice.count({ where: { id: payload.id, tenantId, kind: { not: "STANDARD" } } })) return { error: "Rental invoices are changed in Rentals." }
    const inputError =
      documentLinesError(payload.line_items) ||
      documentDiscountError(payload.line_items, payload.discount, payload.discount_type) ||
      documentDateError(payload.invoice_date, "invoice date", false) ||
      documentDateError(payload.valid_until, "due date", false)
    if (inputError) return { error: inputError }
    await assertLineProducts(tenantId, payload.line_items)
    const saved = await prisma.invoice.findFirst({ where: { id: payload.id, tenantId }, select: { salespersonId: true, invoiceDate: true } })
    await assertOpenPeriod(tenantId, saved?.invoiceDate, payload.invoice_date || new Date())
    await assertSalesperson(tenantId, payload.salesperson_id, saved?.salespersonId)
    const isProforma = payload.type === "PROFORMA"
    const finalType: InvoiceTypeEnum = isProforma ? "PROFORMA" : "TAX_INVOICE"

    const isTaxExempt = Boolean(payload.is_tax_exempt)
    const taxExemptionReason = payload.tax_exemption_reason
    const taxExemptionCertificate = payload.tax_exemption_certificate

    // Tax is decided on the server from the business's country and Settings
    const taxCtx = await getTenantTaxContext(tenantId)
    const supplyType = supplyTypeFor(taxCtx, payload.supplier_state, payload.place_of_supply)
    const items = payload.line_items.map((li) => ({
      qty: li.qty,
      unitPrice: li.unit_price,
      discount: lineDiscountOf(li),
      discountType: lineDiscountTypeOf(li),
      gstRate: isTaxExempt ? 0 : cleanTaxRate(li.tax_percent),
      isExempt: isTaxExempt,
    }))
    const discountFraction = invoiceDiscountFraction(items, payload.discount || 0, payload.discount_type || "PERCENT")
    const summary = computeInvoiceGstSummary(
      items,
      supplyType,
      payload.discount || 0,
      payload.discount_type || "PERCENT",
      {
        isTaxExempt,
        taxExemptionReason,
        taxExemptionCertificate,
      }
    )

    const billToPayload = {
      name: payload.customer_name,
      email: payload.customer_email,
      gstin: payload.customer_gstin,
      reference: payload.reference,
      quotationNumber: payload.quotation_number?.trim().slice(0, 60) || "",
      declaration: payload.declaration || "We declare that this invoice shows the actual price of the goods or services described and that all particulars are true and correct.",
      signatoryName: payload.signatory_name || "",
      signatoryDesignation: payload.signatory_designation || "Authorized Signatory",
      supplierGstin: payload.supplier_gstin,
      supplierState: payload.supplier_state,
    }

    // Credit limit: only the increase over what this invoice already added to the balance
    const before = await prisma.invoice.findFirst({ where: { id: payload.id, tenantId }, select: { total: true, status: true, type: true, contactId: true, billTo: true } })
    if (!before) return { error: "Invoice not found" }
    // Keep what the form doesn't edit (this invoice's template, the sales order it came from, its e-way bill)
    const keptBillTo = (before.billTo && typeof before.billTo === "object" ? before.billTo : {}) as Prisma.JsonObject
    const resolved = resolveInvoiceStatus({ requested: payload.status, isProforma, current: before.status })
    if ("error" in resolved) return { error: resolved.error }
    payload = { ...payload, status: resolved.status as InvoiceStatus }
    if (!isProforma && LIVE_FOR_CREDIT.includes(payload.status)) {
      const already = before.type !== "PROFORMA" && LIVE_FOR_CREDIT.includes(before.status) && before.contactId === payload.contact_id ? Number(before.total) : 0
      await assertCreditLimit(tenantId, payload.contact_id, summary.grandTotal - already)
    }

    // One transaction: header, lines, the customer's statement entry, the journal and the stock
    // movements change together, or not at all.
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // 1. Delete existing line items
      await tx.invoiceItem.deleteMany({
        where: { invoiceId: payload.id },
      })

      // 2. Update invoice header and create new line items
      await tx.invoice.update({
        where: { id: payload.id, tenantId },
        data: {
          invoiceNumber: payload.invoice_number,
          type: finalType as InvoiceType,
          status: (payload.status as DbInvoiceStatus) || "DRAFT",
          invoiceDate: new Date(payload.invoice_date || Date.now()),
          dueDate: new Date(payload.valid_until || payload.invoice_date || Date.now()), // no due date typed: due on the invoice date
          ...(payload.payment_terms === undefined ? {} : { paymentTerms: parsePaymentTerms(payload.payment_terms) }),
          ...(payload.salesperson_id === undefined ? {} : { salespersonId: payload.salesperson_id || null }),
          billTo: { ...keptBillTo, ...billToPayload },
          placeOfSupply: payload.place_of_supply || null,
          subtotal: summary.subtotal,
          taxAmount: summary.totalTax,
          discount: summary.discountAmount,
          total: summary.grandTotal,
          taxSummary: summary as unknown as Prisma.InputJsonObject,
          isTaxExempt,
          taxExemptionReason: taxExemptionReason || null,
          taxExemptionCertificate: taxExemptionCertificate || null,
          notes: payload.notes || null,
          terms: payload.terms_and_conditions || null,
          signatureUrl: payload.signature_url || null,
          items: {
            create: payload.line_items.map((li) => {
              return {
                productId: li.product_id || null,
                description: lineDescription(li),
                serialNumbers: lineSerials(li),
                hsnSacCode: li.hsn_sac || null,
                quantity: li.qty,
                unitPrice: li.unit_price,
                discount: lineDiscountOf(li),
                discountType: lineDiscountTypeOf(li),
                ...invoiceItemTaxColumns(li.qty, li.unit_price, isTaxExempt ? 0 : cleanTaxRate(li.tax_percent), supplyType, discountFraction, lineDiscountOf(li), lineDiscountTypeOf(li)),
              }
            }),
          },
        },
      })

      // ─── Customer statement ───
      // The invoice's customer can't change here, so post against the stored contact,
      // not the contact_id sent by the form.
      const contactId = before.contactId
      if (!isProforma && payload.status !== "DRAFT" && contactId) {
        const newTotal = summary.grandTotal
        const entry = await tx.ledgerEntry.findFirst({ where: { referenceId: payload.id, tenantId } })
        if (entry) {
          const delta = newTotal - Number(entry.amount)
          if (delta !== 0) {
            await tx.contact.update({ where: { id: entry.contactId, tenantId }, data: { balance: { increment: delta } } })
            await tx.ledgerEntry.update({ where: { id: entry.id }, data: { amount: newTotal } })
          }
        } else {
          await recordContactTransaction(tenantId, {
            contactId,
            type: "INVOICE",
            amount: newTotal,
            referenceId: payload.id,
            description: `Invoice ${payload.invoice_number} updated`,
            date: new Date(payload.invoice_date || Date.now()),
          }, tx)
        }
      }

      await syncLedgerIn(tx, tenantId, { kind: "invoice", id: payload.id })
      await syncInvoiceStock(tenantId, { invoiceId: payload.id }, tx)
    }, { timeout: 30_000 })

    revalidatePath("/sales/invoices")
    revalidatePath(`/sales/invoices/${payload.id}`)
    revalidatePath(`/sales/invoices/${payload.id}/edit`)
    return { error: null }
  } catch (error) {
    if ((error as { code?: unknown }).code === "P2002") return { error: `Invoice number ${payload.invoice_number} is already used. Choose another number.` }
    return { error: await actionErrorMessage(error, "The invoice couldn't be saved. Nothing was changed; please try again.") }
  }
}

/* ── Convert Proforma to Official Tax Invoice ── */
export async function convertProformaToInvoice(
  proformaId: string
): Promise<{ success: boolean; newInvoiceNumber?: string; error?: string }> {
  const tenantId = await getTenantWriterId(MODULE)

  try {
    const proforma = await prisma.invoice.findFirst({
      where: { id: proformaId, tenantId },
      include: { items: true, contact: true },
    })

    if (!proforma) {
      return { success: false, error: "Proforma invoice not found" }
    }

    if (proforma.type !== "PROFORMA") {
      return { success: false, error: "Document is already an official Tax Invoice or Credit Note" }
    }
    await assertOpenPeriod(tenantId, proforma.invoiceDate)

    // Generate next official Tax Invoice sequence
    const newInvoiceNumber = await getNextInvoiceNumber("TAX_INVOICE")

    const existingBillTo = (proforma.billTo as Prisma.JsonObject | null) || {}
    const updatedBillTo = {
      ...existingBillTo,
      convertedFromProforma: proforma.invoiceNumber,
      convertedAt: new Date().toISOString(),
    }

    const conversionNote = `[Converted from Proforma ${proforma.invoiceNumber} on ${new Date().toISOString().slice(0, 10)}]`
    const updatedNotes = proforma.notes ? `${proforma.notes}\n${conversionNote}` : conversionNote

    // One transaction: the conversion, the customer's statement entry, the journal and the stock
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.invoice.update({
        where: { id: proforma.id, tenantId },
        data: {
          invoiceNumber: newInvoiceNumber,
          type: "TAX_INVOICE",
          status: "SENT",
          billTo: updatedBillTo,
          notes: updatedNotes,
        },
      })
      if (proforma.contactId) {
        await recordContactTransaction(tenantId, {
          contactId: proforma.contactId,
          type: "INVOICE",
          amount: Number(proforma.total),
          referenceId: proforma.id,
          description: `Tax Invoice ${newInvoiceNumber} (Converted from ${proforma.invoiceNumber})`,
          date: new Date(),
        }, tx)
      }
      await syncLedgerIn(tx, tenantId, { kind: "invoice", id: proformaId })
      await syncInvoiceStock(tenantId, { invoiceId: proformaId }, tx)
    }, { timeout: 30_000 })

    revalidatePath("/sales/invoices")
    revalidatePath(`/sales/invoices/${proformaId}`)
    return { success: true, newInvoiceNumber }
  } catch (error) {
    if ((error as { code?: unknown }).code === "P2002") return { success: false, error: "That invoice number was just taken. Please try again." }
    return { success: false, error: await actionErrorMessage(error, "The proforma couldn't be converted. Nothing was changed; please try again.") }
  }
}

/* ── Delete ── */
/**
 * A draft becomes a live invoice (SENT): its customer statement entry, journal and stock movements are
 * written in one transaction, the same as saving it as sent. Returns false when it wasn't a draft.
 * Used by "Send by email" and "Mark as sent".
 */
async function issueDraftInvoice(tenantId: string, id: string): Promise<boolean> {
  const inv = await prisma.invoice.findFirst({
    where: { id, tenantId },
    select: { status: true, type: true, kind: true, contactId: true, total: true, invoiceNumber: true, invoiceDate: true },
  })
  if (!inv || inv.status !== "DRAFT") return false
  // A rental draft sends its units out as it is issued
  if (inv.kind === "RENTAL") {
    await issueRentalInvoice(tenantId, id)
    return true
  }
  await assertOpenPeriod(tenantId, inv.invoiceDate)
  const live = inv.type !== "PROFORMA" && !!inv.contactId
  let changed = false
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // The customer's row is locked while their balance is checked and raised, so two invoices
    // issued at the same moment can't both slip under the credit limit
    if (live) {
      await tx.$queryRaw`select id from contacts where id = ${inv.contactId}::uuid and tenant_id = ${tenantId}::uuid for update`
      await assertCreditLimit(tenantId, inv.contactId, Number(inv.total || 0), tx)
    }
    const { count } = await tx.invoice.updateMany({ where: { id, tenantId, status: "DRAFT" }, data: { status: "SENT" } })
    if (!count) return
    changed = true
    if (live) {
      const existing = await tx.ledgerEntry.findFirst({ where: { referenceId: id, tenantId }, select: { id: true } })
      if (!existing) {
        await recordContactTransaction(tenantId, {
          contactId: inv.contactId!,
          type: "INVOICE",
          amount: Number(inv.total || 0),
          referenceId: id,
          description: `Invoice ${inv.invoiceNumber} sent`,
          date: inv.invoiceDate ?? new Date(),
        }, tx)
      }
    }
    await syncLedgerIn(tx, tenantId, { kind: "invoice", id })
    await syncInvoiceStock(tenantId, { invoiceId: id }, tx)
  }, { timeout: 30_000 })
  return changed
}

/** One line per invoice that couldn't be changed: our own messages (credit limit) as written, anything else reported */
async function bulkProblem(error: unknown, where: string, id: string): Promise<string> {
  if (error instanceof Error && error.constructor === Error) return error.message
  await reportCaught(error, where, { id })
  return "One invoice couldn't be changed; please try it on its own."
}

/** Drafts become SENT without emailing them (each one as "Mark as sent" would) */
async function _markInvoicesSent(ids: string[]) {
  const tenantId = await getTenantWriterId(MODULE)
  const list = [...new Set(ids)].filter(isRecordId).slice(0, 100)
  let done = 0
  const problems: string[] = []
  for (const id of list) {
    try {
      if (await issueDraftInvoice(tenantId, id)) done++
    } catch (error) {
      problems.push(await bulkProblem(error, "markInvoicesSent", id))
    }
  }
  revalidatePath("/sales/invoices")
  if (done) await logTenantAudit(tenantId, "INVOICES_MARKED_SENT", { metadata: { count: done } })
  return { done, skipped: list.length - done - problems.length, problems }
}
export async function markInvoicesSent(...args: Parameters<typeof _markInvoicesSent>) {
  return safeAction(() => _markInvoicesSent(...args))
}

/** Deletes the drafts among the chosen invoices (managers, as a single delete); others are skipped */
async function _deleteDraftInvoices(ids: string[]) {
  const tenantId = await getTenantManagerId(MODULE)
  const list = [...new Set(ids)].filter(isRecordId).slice(0, 100)
  const drafts = await prisma.invoice.findMany({ where: { tenantId, id: { in: list }, status: "DRAFT" }, select: { id: true } })
  let done = 0
  const problems: string[] = []
  for (const d of drafts) {
    const res = await deleteInvoice(d.id)
    if (res.error) problems.push(res.error)
    else done++
  }
  return { done, skipped: list.length - drafts.length, problems }
}
export async function deleteDraftInvoices(...args: Parameters<typeof _deleteDraftInvoices>) {
  return safeAction(() => _deleteDraftInvoices(...args))
}

export async function deleteInvoice(id: string): Promise<{ error: string | null }> {
  const tenantId = await getTenantManagerId(MODULE)

  try {
    // Only this business's invoice (checked before anything is deleted)
    const owned = await prisma.invoice.findFirst({ where: { id, tenantId }, select: { id: true, invoiceNumber: true, invoiceDate: true, kind: true, status: true } })
    if (!owned) return { error: "Invoice not found" }
    // An issued rental invoice sent units out (or charged for their return): those are undone in Rentals, not by deleting it
    if (owned.kind !== "STANDARD" && owned.status !== "DRAFT") return { error: "An issued rental invoice can't be deleted here. Cancel it in Rentals." }
    // Its payments are deleted with it (cascade); their journals are voided below. None may be in a locked period.
    const invoicePayments = await prisma.payment.findMany({ where: { invoiceId: id, tenantId }, select: { id: true, paymentDate: true, reference: true, amount: true, contactId: true } })
    await assertOpenPeriod(tenantId, owned.invoiceDate, ...invoicePayments.map((p) => p.paymentDate))
    const paymentIds: string[] = invoicePayments.map((p) => p.id)

    // One transaction: the customer's statement entries for the invoice AND its payments are
    // reversed, then the lines, payments and invoice go. A failure part-way leaves nothing half-deleted.
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const entries = await tx.ledgerEntry.findMany({ where: { tenantId, referenceId: { in: [id, ...paymentIds] } } })
      for (const entry of entries) {
        await tx.contact.update({
          where: { id: entry.contactId, tenantId },
          data: { balance: { decrement: entry.amount } },
        })
      }
      if (entries.length) await tx.ledgerEntry.deleteMany({ where: { tenantId, id: { in: entries.map((e: { id: string }) => e.id) } } })
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } })
      await tx.payment.deleteMany({ where: { invoiceId: id, tenantId } })
      // Credit notes used on it get those amounts back
      await releaseCreditUses(tx, tenantId, invoicePayments)
      // Project hours it billed can be invoiced (or changed) again
      await tx.projectTimeEntry.updateMany({ where: { tenantId, billedInvoiceId: id }, data: { isBilled: false, billedInvoiceId: null } })
      await tx.invoice.delete({ where: { id, tenantId } })
      // Journals voided and goods put back in the same transaction
      await syncLedgerIn(tx, tenantId, { kind: "invoice", id })
      for (const paymentId of paymentIds) await syncLedgerIn(tx, tenantId, { kind: "payment", id: paymentId })
      await syncInvoiceStock(tenantId, { invoiceNumber: owned.invoiceNumber }, tx)
    }, { timeout: 30_000 })
    await logTenantAudit(tenantId, "INVOICE_DELETED", { target: { type: "INVOICE", id }, metadata: { invoiceNumber: owned.invoiceNumber, paymentsRemoved: paymentIds.length } })
    await removeDocumentAttachments(tenantId, "INVOICE", id)

    revalidatePath("/sales/invoices")
    return { error: null }
  } catch (error) {
    return { error: await actionErrorMessage(error, "The invoice couldn't be deleted. Nothing was changed; please try again.") }
  }
}

/* ── Email ─────────────────────────────────────────────────────────────────── */
export async function sendInvoiceEmail(
  id: string
): Promise<{ error: string | null }> {
  const tenantId = await getTenantWriterId(MODULE)
  const invoice = await getInvoiceById(id)
  if (!invoice) return { error: "Invoice not found" }

  const recipientEmail = invoice.customer_email
  if (!recipientEmail) return { error: "Customer has no email address" }


  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { error: "RESEND_API_KEY is not configured" }
  if (!process.env.RESEND_DOMAIN) return { error: "RESEND_DOMAIN is not configured" }

  // Generate PDF
  let pdfBuffer: Buffer
  try {
    pdfBuffer = await renderInvoicePdf(invoice)
  } catch (err) {
    console.error("PDF render error:", err)
    return { error: "Failed to generate PDF" }
  }

  // The total saved with the invoice (worked out on the server for its country), in its own currency
  const grandTotal = formatCurrency(Number(invoice.total ?? 0), invoice.currency_code || "INR")
  const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)

  const resend = new Resend(apiKey)
  const supplierName = invoice.tenants?.name || COMPANY.name
  const isProforma = invoice.type === "PROFORMA"
  const documentLabel = isProforma ? "Proforma Invoice" : invoice.invoice_title || "Invoice"
  const issued = invoice.invoice_date
    ? new Date(invoice.invoice_date).toLocaleDateString(invoice.locale || "en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "—"
  // Display name in the From header: no quotes or angle brackets
  const fromName = supplierName.replace(/["<>\r\n]/g, "").trim() || "Invoices"

  // Replies go to the business, not to Genesoft's sending address
  const businessEmail = String(invoice.tenants?.email || "").trim()
  const replyTo = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(businessEmail) ? businessEmail : undefined
  // The business's own logo, only when it's a file in our storage (never a typed-in address)
  const logo = invoice.tenants?.logo_url && isOwnStorageUrl(invoice.tenants.logo_url, "tenant-logos") ? invoice.tenants.logo_url : null

  // Last step before sending (email set up, PDF ready): a draft is issued before it is emailed (credit check, customer statement, books, stock in one
  // transaction): if that fails nothing goes out, so the customer never holds an invoice the books don't
  // The files marked "send with email", read before anything changes (a failure sends nothing)
  let extraFiles: { filename: string; content: Buffer }[]
  try {
    extraFiles = await emailAttachmentsFor(tenantId, "INVOICE", id)
  } catch (error) {
    return { error: error instanceof Error ? error.message : "An attached file couldn't be read" }
  }
  const wasDraft = invoice.status === "DRAFT"
  if (wasDraft) {
    try {
      await issueDraftInvoice(tenantId, id)
    } catch (error) {
      return { error: await bulkProblem(error, "sendInvoiceEmail.issue", id) }
    }
  }

  const { error: emailError } = await resend.emails.send({
    from: `"${fromName}" <invoices@${process.env.RESEND_DOMAIN}>`,
    to: [recipientEmail],
    ...(replyTo ? { replyTo } : {}),
    subject: `${documentLabel} ${invoice.invoice_number} from ${supplierName}`,
    html: wrapBusinessEmailHtml({
      businessName: supplierName,
      logoUrl: logo,
      title: `${documentLabel} ${invoice.invoice_number}`,
      bodyContent: `<p style="margin:0 0 12px">Dear ${esc(invoice.customer_name)},</p>
<p style="margin:0 0 12px">Please find your ${esc(documentLabel.toLowerCase())} attached to this email.</p>
${emailDetailsTable([[`${documentLabel} number`, String(invoice.invoice_number ?? "")], ["Date", issued], ["Total", grandTotal]], true)}
<p style="margin:0 0 20px;font-size:13px;color:#6B6560">${replyTo ? "If you have any questions, just reply to this email." : `If you have any questions, please contact ${esc(supplierName)}.`}</p>
<p style="margin:0">Regards,<br><strong>${esc(supplierName)}</strong></p>`,
    }),
    attachments: [
      {
        filename: `${documentLabel.replace(/\s+/g, "_")}-${invoice.invoice_number}.pdf`,
        content: pdfBuffer,
      },
      ...extraFiles,
    ],
  })

  if (emailError) {
    console.error("Resend error:", emailError)
    revalidatePath("/sales/invoices")
    return { error: wasDraft ? `The invoice is now issued (sent), but the email couldn't be sent: ${emailError.message}` : emailError.message }
  }

  revalidatePath("/sales/invoices")
  revalidatePath(`/sales/invoices/${id}`)
  return { error: null }
}

/**
 * Updates the presentation template preference for a specific invoice.
 */
export async function updateInvoiceTemplate(
  id: string,
  templateId: InvoiceTemplateId
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!TEMPLATE_IDS.includes(templateId)) return { success: false, error: "Unknown template" }
    const tenantId = await getTenantWriterId(MODULE)
    const invoice = await prisma.invoice.findUnique({
      where: { id, tenantId },
      select: { billTo: true }
    })

    if (!invoice) {
      return { success: false, error: "Invoice not found" }
    }

    const currentBillTo = (invoice.billTo as Prisma.JsonObject | null) || {}
    const updatedBillTo = { ...currentBillTo, templateId }

    await prisma.invoice.update({
      where: { id, tenantId },
      data: { billTo: updatedBillTo }
    })

    revalidatePath("/sales/invoices")
    revalidatePath(`/sales/invoices/${id}`)
    return { success: true }
  } catch (err) {
    console.error("Failed to update invoice template:", err)
    return { success: false, error: errorMessage(err) || "Failed to update template" }
  }
}

/**
 * Sets the layout every invoice uses unless one was chosen for that invoice alone.
 */
export async function updateTenantDefaultTemplate(
  templateId: InvoiceTemplateId
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!TEMPLATE_IDS.includes(templateId)) return { success: false, error: "Unknown template" }
    // Anyone who makes invoices picks the layout new invoices use (the look itself stays admin-only)
    const tenantId = await getTenantWriterId(MODULE)
    await patchTenantSettings(tenantId, (settings) => ({ ...settings, invoice_template: templateId }))
    await logTenantAudit(tenantId, "INVOICE_TEMPLATE_DEFAULT_CHANGED", { metadata: { templateId } })

    revalidatePath("/sales/invoices")
    revalidatePath("/sales/invoices/templates")
    return { success: true }
  } catch (err) {
    console.error("Failed to update tenant default template:", err)
    return { success: false, error: errorMessage(err) || "Failed to update default template" }
  }
}

/** Saves the business's invoice look: colour, sections shown, title, footer and default text (admins). */
async function _updateInvoiceDesign(raw: Partial<InvoiceDesign>): Promise<InvoiceDesign> {
  const tenantId = await getTenantAdminId()
  const problem = invoiceDesignProblem(raw)
  if (problem) throw new Error(problem)
  const design = parseInvoiceDesign(raw)
  await patchTenantSettings(tenantId, (settings) => ({ ...settings, invoice_design: design }))
  await logTenantAudit(tenantId, "INVOICE_DESIGN_UPDATED", { metadata: { fields: Object.keys(raw) } })
  revalidatePath("/sales/invoices", "layout")
  return design
}

/* Exported as ActionResult (safeAction): the screen shows the real message; the client calls unwrap() */
export async function updateInvoiceDesign(...args: Parameters<typeof _updateInvoiceDesign>) {
  return safeAction(() => _updateInvoiceDesign(...args))
}
