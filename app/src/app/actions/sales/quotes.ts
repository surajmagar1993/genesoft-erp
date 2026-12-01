"use server"

import { dueOnReceipt } from "@/lib/payment-terms"
import { emailAttachmentsFor, removeDocumentAttachments } from "@/lib/attachments-server"
import { documentDiscountError, documentLinesError } from "@/lib/invoice-input"
import { assertSalesperson } from "@/lib/salesperson"
import { contactPlaceOfSupply } from "@/lib/invoice-lines"
import { getTenantTaxContext, supplyTypeFor } from "@/lib/tenant-tax"
import { actionErrorMessage } from "@/lib/safe-action"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { revalidatePath } from "next/cache"
import { fromRow, toRow, toRows } from "@/lib/pg-row"
import { documentTotals } from "@/lib/document-totals"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { isUuid } from "@/lib/utils"
import type { Prisma } from "@prisma/client"
import { peekSequence } from "@/lib/sequence"
import { safeAction } from "@/lib/safe-action"
import { quoteAsInvoiceView } from "@/lib/quote-view"
import { emailSalesDocument } from "@/lib/document-email"
import { buildInvoiceLines } from "@/lib/invoice-lines"
import { nextInvoiceNumber } from "@/lib/invoice-number"
import { planLimitError } from "@/lib/plan-limits"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { syncLedgerIn } from "@/lib/ledger"
import { syncInvoiceStock } from "@/lib/stock"
import { fireWorkflowEvent } from "@/lib/workflow-engine"
import { logTenantAudit } from "@/lib/tenant-audit"

/** Documents are always in the business's own currency (never a browser-sent or "INR" default). */
async function tenantCurrency(tenantId: string): Promise<string> {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } })
  return t?.currencyCode || "INR"
}
import { prisma } from "@/lib/prisma"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "sales" as const

/* ── Types ── */
export type QuoteStatus = "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED"

export interface QuoteLineItemDB {
  id: string
  quote_id: string
  product_name: string
  description: string | null
  qty: number
  unit_price: number
  tax_percent: number
  /** The line's own discount as entered; line_total is after it */
  discount?: number
  discount_type?: "PERCENT" | "FIXED"
  line_total: number
}

export interface QuoteDB {
  id: string
  quote_number: string
  customer_name: string
  customer_email: string
  quote_date: string
  valid_until: string | null
  reference: string | null
  status: QuoteStatus
  subtotal: number
  tax_amount: number
  discount: number
  discount_type: "PERCENT" | "FIXED"
  total: number
  notes: string | null
  terms_and_conditions: string | null
  tenant_id: string
  contact_id: string | null
  salesperson_id?: string | null
  currency_code: string
  created_at: string
  updated_at: string
  quote_items?: QuoteLineItemDB[]
}

/* ── Read All ── */
export async function getQuotes(
    page: number = 1, 
    limit: number = 10,
    filters?: { status?: QuoteStatus; expired?: boolean; search?: string }
) {
  try {
    const tenantId = await getTenantId(MODULE)
    const q = filters?.search?.trim()
    const now = new Date()
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    const where: Prisma.QuoteWhereInput = {
      tenantId,
      ...(filters?.status ? { status: filters.status } : {}),
      // Expired: marked so, or a draft/sent quote past its "valid until" date (the list labels those Expired too)
      ...(filters?.expired ? { AND: [{ OR: [{ status: "EXPIRED" }, { status: { in: ["DRAFT", "SENT"] }, validUntil: { lt: today } }] }] } : {}),
      ...(q ? { OR: [{ quoteNumber: { contains: q, mode: "insensitive" } }, { customerName: { contains: q, mode: "insensitive" } }] } : {}),
    }
    const [rows, total] = await Promise.all([
      prisma.quote.findMany({ where, include: { items: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
      prisma.quote.count({ where }),
    ])
    return { data: rows.map((r) => ({ ...toRow<QuoteDB>("Quote", r), quoteItem: toRows<QuoteLineItemDB>("QuoteItem", r.items) })), total }
  } catch (err) {
    console.error("getQuotes error:", err)
    return { data: [], total: 0 }
  }
}

/* ── Read One ── */
export async function getQuoteById(id: string): Promise<QuoteDB | null> {
  if (!isUuid(id)) return null
  const tenantId = await getTenantId(MODULE)
  const row = await prisma.quote.findFirst({ where: { id, tenantId }, include: { items: true } })
  return row ? { ...toRow<QuoteDB>("Quote", row), quote_items: toRows<QuoteLineItemDB>("QuoteItem", row.items) } : null
}

/* ── Create ── */
export interface CreateQuotePayload {
  quote_number: string
  customer_name: string
  customer_email: string
  quote_date: string
  valid_until?: string
  reference?: string
  status: QuoteStatus
  discount: number
  discount_type: "PERCENT" | "FIXED"
  notes?: string
  terms_and_conditions?: string
  contact_id?: string | null
  /** Team member credited with the sale */
  salesperson_id?: string | null
  currency_code: string
  line_items: Array<{
    product_name: string
    description?: string
    qty: number
    unit_price: number
    tax_percent: number
  }>
}

/** How Indian GST splits for this customer (CGST+SGST or IGST); one tax line elsewhere. */
async function documentSupplyType(tenantId: string, contactId: string | null | undefined) {
  const ctx = await getTenantTaxContext(tenantId)
  if (ctx.regime.mode !== "IN_GST") return "single" as const
  const contact = contactId ? await prisma.contact.findFirst({ where: { id: contactId, tenantId }, select: { gstin: true, billingAddress: true } }) : null
  return supplyTypeFor(ctx, undefined, contactPlaceOfSupply(contact) || "")
}

/** Header fields and line items, with totals worked out on the server. */
async function quoteData(tenantId: string, payload: Omit<CreateQuotePayload, "currency_code"> & { currency_code?: string }, savedSalespersonId?: string | null) {
  const { line_items, ...headerFields } = payload
  // The same checks as invoices: line discounts, and a fixed document discount within the lines after theirs
  const inputError = documentLinesError(line_items) || documentDiscountError(line_items, headerFields.discount, headerFields.discount_type)
  if (inputError) throw new Error(inputError)
  const { items, subtotal, taxAmount, total } = documentTotals(line_items, headerFields.discount, headerFields.discount_type, await documentSupplyType(tenantId, headerFields.contact_id))
  const header = fromRow("Quote", {
    ...headerFields,
    subtotal,
    tax_amount: taxAmount,
    total,
    currency_code: await tenantCurrency(tenantId),
    valid_until: headerFields.valid_until || null,
  }) as Omit<Prisma.QuoteUncheckedCreateInput, "tenantId">
  await assertTenantRefs(tenantId, { contact: header.contactId })
  await assertSalesperson(tenantId, header.salespersonId, savedSalespersonId)
  return { header, items: items.map((li) => fromRow("QuoteItem", li) as Omit<Prisma.QuoteItemCreateManyInput, "quoteId">) }
}

export async function createQuote(
  payload: CreateQuotePayload
): Promise<{ id: string | null; error: string | null }> {
  try {
    const tenantId = await getTenantWriterId(MODULE)
    const { header, items } = await quoteData(tenantId, payload)
    const quote = await prisma.quote.create({ data: { ...header, tenantId, items: { create: items } }, select: { id: true } })
    revalidatePath("/sales/quotes")
    return { id: quote.id, error: null }
  } catch (err) {
    console.error("createQuote error:", err)
    return { id: null, error: await actionErrorMessage(err, "Failed to create quote") }
  }
}

/* ── Update ── */
export interface UpdateQuotePayload extends CreateQuotePayload {
  id: string
}

export async function updateQuote(
  payload: UpdateQuotePayload
): Promise<{ error: string | null }> {
  try {
    const tenantId = await getTenantWriterId(MODULE)
    const { id, ...fields } = payload
    const saved = isUuid(id) ? await prisma.quote.findFirst({ where: { id, tenantId }, select: { salespersonId: true } }) : null
    const { header, items } = await quoteData(tenantId, fields, saved?.salespersonId)

    // Header and lines together; nothing changes unless the quote is this business's
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.quote.updateMany({ where: { id, tenantId }, data: header })
      if (count === 0) throw new Error("Quote not found")
      await tx.quoteItem.deleteMany({ where: { quoteId: id } })
      if (items.length > 0) await tx.quoteItem.createMany({ data: items.map((li) => ({ ...li, quoteId: id })) })
    })

    revalidatePath("/sales/quotes")
    revalidatePath(`/sales/quotes/${id}/edit`)
    return { error: null }
  } catch (err) {
    console.error("updateQuote error:", err)
    return { error: await actionErrorMessage(err, "Failed to update quote") }
  }
}

/* ── Delete ── */
export async function deleteQuote(id: string): Promise<{ error: string | null }> {
  try {
    const tenantId = await getTenantManagerId(MODULE)
    const quote = isUuid(id) ? await prisma.quote.findFirst({ where: { id, tenantId }, select: { quoteNumber: true } }) : null
    if (!quote) return { error: "Quote not found" }
    const { count } = await prisma.quote.deleteMany({ where: { id, tenantId } })
    if (count === 0) return { error: "Quote not found" }
    await logTenantAudit(tenantId, "QUOTE_DELETED", { target: { type: "QUOTE", id }, metadata: { quoteNumber: quote.quoteNumber } })
    await removeDocumentAttachments(tenantId, "QUOTE", id)
  } catch (err) {
    console.error("deleteQuote error:", err)
    if ((err as { code?: string })?.code === "P2003") return { error: "This quote has been turned into a sales order, so it can't be deleted." }
    return { error: await actionErrorMessage(err, "Failed to delete quote") }
  }

  revalidatePath("/sales/quotes")
  return { error: null }
}

/** The next quote number (QT-2026-0001…) for the new-quote form. */
export async function getNextQuoteNumber(): Promise<string> {
  const tenantId = await getTenantId(MODULE)
  return peekSequence(prisma, "quote", tenantId, `QT-${new Date().getFullYear()}-`)
}


/* ── Quote view, status and conversion (Phase 1 Step 2) ── */

/** The quote laid out like an invoice (Standard layout, titled "Quotation") for the screen and PDF */
export async function getQuoteView(id: string): Promise<InvoiceDB | null> {
  if (!isUuid(id)) return null
  const tenantId = await getTenantId(MODULE)
  return quoteAsInvoiceView(tenantId, id)
}

const QUOTE_STATUSES: QuoteStatus[] = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"]

async function _setQuoteStatus(id: string, status: QuoteStatus) {
  const tenantId = await getTenantWriterId(MODULE)
  if (!isUuid(id) || !QUOTE_STATUSES.includes(status)) throw new Error("Quote not found")
  const { count } = await prisma.quote.updateMany({ where: { id, tenantId }, data: { status } })
  if (!count) throw new Error("Quote not found")
  revalidatePath("/sales/quotes")
  return { status }
}
/** Mark as sent / accepted / declined (quotes don't touch the books) */
export async function setQuoteStatus(...args: Parameters<typeof _setQuoteStatus>) {
  return safeAction(() => _setQuoteStatus(...args))
}

const bulkIds = (ids: string[]) => [...new Set(ids)].filter(isUuid).slice(0, 100)

async function _markQuotesSent(ids: string[]) {
  const tenantId = await getTenantWriterId(MODULE)
  const list = bulkIds(ids)
  const { count } = await prisma.quote.updateMany({ where: { tenantId, id: { in: list }, status: "DRAFT" }, data: { status: "SENT" } })
  revalidatePath("/sales/quotes")
  return { done: count, skipped: list.length - count, problems: [] as string[] }
}
export async function markQuotesSent(...args: Parameters<typeof _markQuotesSent>) {
  return safeAction(() => _markQuotesSent(...args))
}

async function _deleteQuotes(ids: string[]) {
  await getTenantManagerId(MODULE)
  const list = bulkIds(ids)
  let done = 0
  const problems: string[] = []
  for (const id of list) {
    const res = await deleteQuote(id)
    if (res.error) problems.push(res.error)
    else done++
  }
  return { done, skipped: 0, problems }
}
/** Managers: deletes the chosen quotes (one that became a sales order is kept and reported) */
export async function deleteQuotes(...args: Parameters<typeof _deleteQuotes>) {
  return safeAction(() => _deleteQuotes(...args))
}

async function _convertQuoteToInvoice(id: string) {
  const tenantId = await getTenantWriterId(MODULE)
  if (!isUuid(id)) throw new Error("Quote not found")
  const quote = await prisma.quote.findFirst({
    where: { id, tenantId },
    include: { items: true, contact: { select: { displayName: true, email: true, gstin: true, billingAddress: true } } },
  })
  if (!quote) throw new Error("Quote not found")
  const contactId = quote.contactId
  if (!contactId) throw new Error("Choose a customer on the quote first")
  if (!quote.items.length) throw new Error("The quote has no items")
  const limit = await planLimitError(tenantId, "invoicesPerMonth")
  if (limit) throw new Error(limit)

  const placeOfSupply = contactPlaceOfSupply(quote.contact)
  const built = await buildInvoiceLines(
    tenantId,
    quote.items.map((li) => ({
      description: li.description?.trim() ? `${li.productName} — ${li.description}` : li.productName,
      quantity: Number(li.qty),
      unitPrice: Number(li.unitPrice),
      taxRate: Number(li.taxPercent ?? 0),
      discount: Number(li.discount || 0),
      discountType: li.discountType,
    })),
    placeOfSupply,
    { discount: Number(quote.discount || 0), discountType: quote.discountType }
  )
  const invoiceNumber = await nextInvoiceNumber(tenantId)

  // One transaction with the quote row locked: a quote is billed once, whether straight to an invoice
  // or through a sales order, even from two tabs at once
  const invoice = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`select id from quotes where id = ${id}::uuid and tenant_id = ${tenantId}::uuid for update`
    const billed = await tx.invoice.findFirst({ where: { tenantId, status: { not: "CANCELLED" }, billTo: { path: ["quoteId"], equals: quote.id } }, select: { invoiceNumber: true } })
    if (billed) throw new Error(`Already invoiced as ${billed.invoiceNumber}`)
    const order = await tx.salesOrder.findFirst({ where: { tenantId, quoteId: quote.id }, select: { orderNumber: true } })
    if (order) throw new Error(`This quote became sales order ${order.orderNumber}: invoice the order instead`)
    // A draft invoice (it reaches the customer's statement when it is sent)
    const created = await tx.invoice.create({
      data: {
        tenantId,
        contactId,
        salespersonId: quote.salespersonId,
        invoiceNumber,
        type: "TAX_INVOICE",
        status: "DRAFT",
        ...dueOnReceipt(new Date()),
        billTo: {
          name: quote.contact?.displayName || quote.customerName,
          email: quote.contact?.email || quote.customerEmail || "",
          gstin: quote.contact?.gstin || null,
          address: quote.contact?.billingAddress || null,
          reference: quote.reference || "",
          quotationNumber: quote.quoteNumber,
          quoteId: quote.id,
        },
        placeOfSupply,
        subtotal: built.subtotal,
        taxAmount: built.taxAmount,
        discount: built.discount,
        total: built.total,
        currencyCode: built.currencyCode,
        notes: quote.notes || null,
        terms: quote.termsAndConditions || null,
        items: { create: built.items },
      },
      select: { id: true, invoiceNumber: true, status: true },
    })
    // As every invoice save: journal and stock follow the document in the same transaction
    await syncLedgerIn(tx, tenantId, { kind: "invoice", id: created.id })
    await syncInvoiceStock(tenantId, { invoiceId: created.id }, tx)
    await tx.quote.updateMany({ where: { id, tenantId, status: { in: ["DRAFT", "SENT"] } }, data: { status: "ACCEPTED" } })
    return created
  }, { timeout: 30_000 })

  fireWorkflowEvent(tenantId, "INVOICE_CREATED", { total: built.total, customerName: quote.contact?.displayName || quote.customerName, status: invoice.status, invoiceNumber: invoice.invoiceNumber }, invoice.id)
  revalidatePath("/sales/quotes")
  revalidatePath("/sales/invoices")
  return { invoiceId: invoice.id }
}
/** A draft invoice from the quote's lines (carries the quotation number); the quote becomes Accepted */
export async function convertQuoteToInvoice(...args: Parameters<typeof _convertQuoteToInvoice>) {
  return safeAction(() => _convertQuoteToInvoice(...args))
}

async function _sendQuoteEmail(id: string) {
  const tenantId = await getTenantWriterId(MODULE)
  const quote = isUuid(id) ? await quoteAsInvoiceView(tenantId, id) : null
  if (!quote) throw new Error("Quote not found")
  const { to } = await emailSalesDocument(quote, { label: "Quotation", intro: "Please find our quotation attached to this email.", dueLabel: "Valid until", files: await emailAttachmentsFor(tenantId, "QUOTE", id) })
  await prisma.quote.updateMany({ where: { id, tenantId, status: "DRAFT" }, data: { status: "SENT" } })
  revalidatePath("/sales/quotes")
  return { to }
}
/** Emails the quotation PDF to the customer; a draft becomes Sent */
export async function sendQuoteEmail(...args: Parameters<typeof _sendQuoteEmail>) {
  return safeAction(() => _sendQuoteEmail(...args))
}
