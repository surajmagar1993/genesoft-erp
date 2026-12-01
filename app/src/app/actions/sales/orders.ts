"use server"

import { dueOnReceipt } from "@/lib/payment-terms"
import { emailAttachmentsFor, removeDocumentAttachments } from "@/lib/attachments-server"
import { documentDiscountError, documentLinesError } from "@/lib/invoice-input"
import { assertSalesperson } from "@/lib/salesperson"
import { getTenantTaxContext, supplyTypeFor } from "@/lib/tenant-tax"
import { actionErrorMessage } from "@/lib/safe-action"
import { reportCaught } from "@/lib/error-reporting"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { revalidatePath } from "next/cache"
import { fromRow, toRow, toRows } from "@/lib/pg-row"
import { documentTotals } from "@/lib/document-totals"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { isUuid } from "@/lib/utils"
import type { Prisma } from "@prisma/client"
import { nextSequence, peekSequence } from "@/lib/sequence"
import { buildInvoiceLines, contactPlaceOfSupply } from "@/lib/invoice-lines"
import { nextInvoiceNumber } from "@/lib/invoice-number"
import { planLimitError } from "@/lib/plan-limits"
import { syncLedgerIn } from "@/lib/ledger"
import { syncInvoiceStock } from "@/lib/stock"
import { fireWorkflowEvent } from "@/lib/workflow-engine"
import { logTenantAudit } from "@/lib/tenant-audit"
import { safeAction } from "@/lib/safe-action"
import { orderAsInvoiceView } from "@/lib/quote-view"
import { emailSalesDocument } from "@/lib/document-email"
import type { InvoiceDB } from "@/app/actions/sales/invoices"

/** Documents are always in the business's own currency (never a browser-sent or "INR" default). */
async function tenantCurrency(tenantId: string): Promise<string> {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } })
  return t?.currencyCode || "INR"
}
import { prisma } from "@/lib/prisma"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "sales" as const

/* ── Types ── */
export type SalesOrderStatus = "DRAFT" | "CONFIRMED" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED"

export interface SalesOrderLineItemDB {
  id: string
  order_id: string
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

export interface SalesOrderDB {
  id: string
  order_number: string
  customer_name: string
  customer_email: string
  order_date: string
  expected_date: string | null
  reference: string | null
  status: SalesOrderStatus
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
  quote_id: string | null
  currency_code: string
  created_at: string
  updated_at: string
  sales_order_items?: SalesOrderLineItemDB[]
}

/* ── Read All ── */
export async function getOrders(
    page: number = 1, 
    limit: number = 10,
    filters?: { status?: SalesOrderStatus; search?: string }
): Promise<{ data: SalesOrderDB[]; total: number }> {
  try {
    const tenantId = await getTenantId(MODULE)
    const q = filters?.search?.trim()
    const where: Prisma.SalesOrderWhereInput = {
      tenantId,
      ...(filters?.status ? { status: filters.status } : {}),
      ...(q ? { OR: [{ orderNumber: { contains: q, mode: "insensitive" } }, { customerName: { contains: q, mode: "insensitive" } }] } : {}),
    }
    const [rows, total] = await Promise.all([
      prisma.salesOrder.findMany({ where, include: { items: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
      prisma.salesOrder.count({ where }),
    ])
    return { data: rows.map(orderRow), total }
  } catch (err) {
    // Shown to the user as an empty list: make sure the fault reaches System Logs
    await reportCaught(err, "getOrders")
    return { data: [], total: 0 }
  }
}

function orderRow(r: Prisma.SalesOrderGetPayload<{ include: { items: true } }>): SalesOrderDB {
  return { ...toRow<SalesOrderDB>("SalesOrder", r), sales_order_items: toRows<SalesOrderLineItemDB>("SalesOrderItem", r.items) }
}

/* ── Read One ── */
export async function getOrderById(id: string): Promise<SalesOrderDB | null> {
  if (!isUuid(id)) return null
  const tenantId = await getTenantId(MODULE)
  const row = await prisma.salesOrder.findFirst({ where: { id, tenantId }, include: { items: true } })
  return row ? orderRow(row) : null
}

/* ── Create ── */
export interface CreateOrderPayload {
  order_number: string
  customer_name: string
  customer_email: string
  order_date: string
  expected_date?: string
  reference?: string
  status: SalesOrderStatus
  discount: number
  discount_type: "PERCENT" | "FIXED"
  notes?: string
  terms_and_conditions?: string
  contact_id?: string | null
  /** Team member credited with the sale */
  salesperson_id?: string | null
  quote_id?: string | null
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
async function orderData(tenantId: string, payload: Omit<CreateOrderPayload, "currency_code"> & { currency_code?: string }, savedSalespersonId?: string | null) {
  const { line_items, ...headerFields } = payload
  // The same checks as invoices: line discounts, and a fixed document discount within the lines after theirs
  const inputError = documentLinesError(line_items) || documentDiscountError(line_items, headerFields.discount, headerFields.discount_type)
  if (inputError) throw new Error(inputError)
  const { items, subtotal, taxAmount, total } = documentTotals(line_items, headerFields.discount, headerFields.discount_type, await documentSupplyType(tenantId, headerFields.contact_id))
  const header = fromRow("SalesOrder", {
    ...headerFields,
    subtotal,
    tax_amount: taxAmount,
    total,
    currency_code: await tenantCurrency(tenantId),
    expected_date: headerFields.expected_date || null,
  }) as Omit<Prisma.SalesOrderUncheckedCreateInput, "tenantId">
  await assertTenantRefs(tenantId, { contact: header.contactId, quote: header.quoteId })
  await assertSalesperson(tenantId, header.salespersonId, savedSalespersonId)
  return { header, items: items.map((li) => fromRow("SalesOrderItem", li) as Omit<Prisma.SalesOrderItemCreateManyInput, "orderId">) }
}

export async function createOrder(
  payload: CreateOrderPayload
): Promise<{ id: string | null; error: string | null }> {
  try {
    const tenantId = await getTenantWriterId(MODULE)
    const { header, items } = await orderData(tenantId, payload)
    const order = await prisma.salesOrder.create({ data: { ...header, tenantId, items: { create: items } }, select: { id: true } })
    revalidatePath("/sales/orders")
    return { id: order.id, error: null }
  } catch (err) {
    console.error("createOrder error:", err)
    return { id: null, error: await actionErrorMessage(err, "Failed to create order") }
  }
}

/* ── Update ── */
export interface UpdateOrderPayload extends CreateOrderPayload {
  id: string
}

/** The moves an order's status may make: forward only, and cancel until it is delivered */
const ORDER_MOVES: Record<SalesOrderStatus, SalesOrderStatus[]> = {
  DRAFT: ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"],
  CONFIRMED: ["PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"],
  PROCESSING: ["SHIPPED", "DELIVERED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "CANCELLED"],
  DELIVERED: [],
  CANCELLED: [],
}

/**
 * Checks a status change with the order row locked (call inside the transaction that saves it).
 * Returns the reason it isn't allowed, or null. An order with a live (not cancelled) invoice can't be cancelled.
 */
async function orderStatusProblem(tx: Prisma.TransactionClient, tenantId: string, id: string, next: SalesOrderStatus): Promise<string | null> {
  const rows: { status: SalesOrderStatus }[] = await tx.$queryRaw`select status::text as status from sales_orders where id = ${id}::uuid and tenant_id = ${tenantId}::uuid for update`
  if (!rows.length) return "Sales order not found"
  const current = rows[0].status
  if (current === next) return null
  if (!ORDER_MOVES[current]?.includes(next)) return `A ${current.toLowerCase()} order can't be marked ${next.toLowerCase()}`
  if (next === "CANCELLED") {
    const live = await tx.invoice.findFirst({ where: { tenantId, status: { not: "CANCELLED" }, billTo: { path: ["salesOrderId"], equals: id } }, select: { invoiceNumber: true } })
    if (live) return `This order was invoiced as ${live.invoiceNumber}; cancel or credit that invoice first`
  }
  return null
}

export async function updateOrder(
  payload: UpdateOrderPayload
): Promise<{ error: string | null }> {
  try {
    // Cancelling is a void: managers only (as the Cancel button)
    const tenantId = payload.status === "CANCELLED" ? await getTenantManagerId(MODULE) : await getTenantWriterId(MODULE)
    const { id, ...fields } = payload
    const saved = isUuid(id) ? await prisma.salesOrder.findFirst({ where: { id, tenantId }, select: { salespersonId: true } }) : null
    const { header, items } = await orderData(tenantId, fields, saved?.salespersonId)

    // Header and lines together; nothing changes unless the order is this business's
    let cancelled = false
    await prisma.$transaction(async (tx) => {
      // A status change on the form follows the same rules as the status buttons
      const before = await tx.salesOrder.findFirst({ where: { id, tenantId }, select: { status: true } })
      if (!before) throw new Error("Order not found")
      if (before.status !== fields.status) {
        const problem = await orderStatusProblem(tx, tenantId, id, fields.status)
        if (problem) throw new Error(problem)
        cancelled = fields.status === "CANCELLED"
      }
      const { count } = await tx.salesOrder.updateMany({ where: { id, tenantId }, data: header })
      if (count === 0) throw new Error("Order not found")
      await tx.salesOrderItem.deleteMany({ where: { orderId: id } })
      if (items.length > 0) await tx.salesOrderItem.createMany({ data: items.map((li) => ({ ...li, orderId: id })) })
    })

    if (cancelled) await logTenantAudit(tenantId, "SALES_ORDER_CANCELLED", { target: { type: "SALES_ORDER", id }, metadata: { orderNumber: fields.order_number } })
    revalidatePath("/sales/orders")
    revalidatePath(`/sales/orders/${id}/edit`)
    return { error: null }
  } catch (err) {
    console.error("updateOrder error:", err)
    return { error: await actionErrorMessage(err, "Failed to update order") }
  }
}

/* ── Delete ── */
export async function deleteOrder(id: string): Promise<{ error: string | null }> {
  try {
    const tenantId = await getTenantManagerId(MODULE)
    const order = isUuid(id) ? await prisma.salesOrder.findFirst({ where: { id, tenantId }, select: { orderNumber: true } }) : null
    if (!order) return { error: "Order not found" }
    // Invoices point to their order inside their JSON, so the database wouldn't stop this delete
    const billed = await prisma.invoice.findFirst({ where: { tenantId, billTo: { path: ["salesOrderId"], equals: id } }, select: { invoiceNumber: true } })
    if (billed) return { error: `Order ${order.orderNumber} was invoiced as ${billed.invoiceNumber}, so it can't be deleted. Cancel it instead.` }
    const { count } = await prisma.salesOrder.deleteMany({ where: { id, tenantId } })
    if (count === 0) return { error: "Order not found" }
    await logTenantAudit(tenantId, "SALES_ORDER_DELETED", { target: { type: "SALES_ORDER", id }, metadata: { orderNumber: order.orderNumber } })
    await removeDocumentAttachments(tenantId, "ORDER", id)
  } catch (err) {
    console.error("deleteOrder error:", err)
    if ((err as { code?: string })?.code === "P2003") return { error: "This order has been invoiced or delivered, so it can't be deleted. Cancel it instead." }
    return { error: await actionErrorMessage(err, "Failed to delete order") }
  }

  revalidatePath("/sales/orders")
  return { error: null }
}

/* ── Convert Quote to Order ── */
export async function convertQuoteToOrder(quoteId: string): Promise<{ orderId: string | null; error: string | null }> {
  const tenantId = await getTenantWriterId(MODULE)

  // 1. Fetch the quote
  const quote = isUuid(quoteId) ? await prisma.quote.findFirst({ where: { id: quoteId, tenantId }, include: { items: true } }) : null
  if (!quote) return { orderId: null, error: "Quote not found" }
  // A quote becomes one order, and not after it was invoiced directly
  const existing = await prisma.salesOrder.findFirst({ where: { tenantId, quoteId: quote.id }, select: { orderNumber: true } })
  if (existing) return { orderId: null, error: `Already turned into sales order ${existing.orderNumber}` }
  const invoiced = await prisma.invoice.findFirst({ where: { tenantId, status: { not: "CANCELLED" }, billTo: { path: ["quoteId"], equals: quote.id } }, select: { invoiceNumber: true } })
  if (invoiced) return { orderId: null, error: `Already invoiced as ${invoiced.invoiceNumber}` }

  // 2. Map payload
  const payload: CreateOrderPayload = {
    order_number: await nextSequence(prisma, "salesOrder", tenantId, `SO-${new Date().getFullYear()}-`),
    customer_name: quote.customerName,
    customer_email: quote.customerEmail,
    order_date: new Date().toISOString().split("T")[0],
    // The customer's own P.O. (the quote stays linked by quote_id and shows as Quotation#)
    reference: quote.reference ?? undefined,
    status: "DRAFT",
    discount: Number(quote.discount),
    discount_type: quote.discountType,
    notes: quote.notes ?? undefined,
    terms_and_conditions: quote.termsAndConditions ?? undefined,
    contact_id: quote.contactId,
    salesperson_id: quote.salespersonId,
    quote_id: quote.id,
    currency_code: quote.currencyCode || (await tenantCurrency(tenantId)),
    line_items: quote.items.map((item) => ({
      product_name: item.productName,
      description: item.description ?? undefined,
      qty: Number(item.qty),
      unit_price: Number(item.unitPrice),
      tax_percent: Number(item.taxPercent),
      discount: Number(item.discount || 0),
      discount_type: item.discountType,
    })),
  }

  // 3. Create the order
  const result = await createOrder(payload)

  // 4. Update the quote status to ACCEPTED
  if (result.id && !result.error) {
    await prisma.quote.updateMany({ where: { id: quoteId, tenantId }, data: { status: "ACCEPTED" } })
    revalidatePath("/sales/quotes")
  }

  return { orderId: result.id, error: result.error }
}

/**
 * Turns a sales order into a DRAFT invoice (tax from the business's rules,
 * the normal invoice number) for review; it reaches the ledger and stock
 * when it is sent. An order can be invoiced once.
 */
export async function convertOrderToInvoice(orderId: string): Promise<{ invoiceId: string | null; error: string | null }> {
  const tenantId = await getTenantWriterId(MODULE)
  try {
    const order = isUuid(orderId) ? await prisma.salesOrder.findFirst({
      where: { id: orderId, tenantId },
      include: { items: true, contact: { select: { displayName: true, email: true, gstin: true, billingAddress: true } }, quote: { select: { quoteNumber: true } } },
    }) : null
    if (!order) return { invoiceId: null, error: "Sales order not found" }
    if (order.status === "CANCELLED") return { invoiceId: null, error: "This order is cancelled" }
    if (!order.contactId) return { invoiceId: null, error: "Choose a customer on the order first" }
    const contactId = order.contactId
    const limit = await planLimitError(tenantId, "invoicesPerMonth")
    if (limit) return { invoiceId: null, error: limit }

    const built = await buildInvoiceLines(
      tenantId,
      (order.items as { productName: string; description: string | null; qty: unknown; unitPrice: unknown; taxPercent: unknown; discount: unknown; discountType: string }[]).map((li) => ({
        description: li.description?.trim() ? `${li.productName} — ${li.description}` : li.productName,
        quantity: Number(li.qty),
        unitPrice: Number(li.unitPrice),
        taxRate: Number(li.taxPercent ?? 0),
        discount: Number(li.discount || 0),
        discountType: li.discountType,
      })),
      contactPlaceOfSupply(order.contact),
      { discount: Number(order.discount || 0), discountType: order.discountType }
    )
    const invoiceNumber = await nextInvoiceNumber(tenantId)

    // One transaction with the order row locked: an order (and the quote it came from) is billed once
    const invoice = await prisma.$transaction(async (tx) => {
      const locked: { status: string }[] = await tx.$queryRaw`select status::text as status from sales_orders where id = ${order.id}::uuid and tenant_id = ${tenantId}::uuid for update`
      // Read again under the lock: a cancel saved a moment ago wins
      if (locked[0]?.status === "CANCELLED") throw new Error("This order is cancelled")
      // A cancelled invoice doesn't count: the order can be invoiced again
      const already = await tx.invoice.findFirst({ where: { tenantId, status: { not: "CANCELLED" }, billTo: { path: ["salesOrderId"], equals: order.id } }, select: { invoiceNumber: true } })
      if (already) throw new Error(`Already invoiced as ${already.invoiceNumber}`)
      if (order.quoteId) {
        const viaQuote = await tx.invoice.findFirst({ where: { tenantId, status: { not: "CANCELLED" }, billTo: { path: ["quoteId"], equals: order.quoteId } }, select: { invoiceNumber: true } })
        if (viaQuote) throw new Error(`Its quote was already invoiced as ${viaQuote.invoiceNumber}`)
      }
      const created = await tx.invoice.create({
        data: {
          tenantId,
          contactId,
          salespersonId: order.salespersonId,
          invoiceNumber,
          type: "TAX_INVOICE",
          status: "DRAFT",
          ...dueOnReceipt(new Date()),
          billTo: {
            name: order.contact?.displayName || order.customerName,
            email: order.contact?.email || order.customerEmail || "",
            gstin: order.contact?.gstin || null,
            address: order.contact?.billingAddress || null,
            reference: order.orderNumber,
            quotationNumber: order.quote?.quoteNumber || "",
            salesOrderId: order.id,
          },
          placeOfSupply: contactPlaceOfSupply(order.contact),
          subtotal: built.subtotal,
          taxAmount: built.taxAmount,
          discount: built.discount,
          total: built.total,
          currencyCode: built.currencyCode,
          notes: order.notes || `From sales order ${order.orderNumber}`,
          terms: order.termsAndConditions || null,
          items: { create: built.items },
        },
        select: { id: true, invoiceNumber: true, status: true },
      })
      // As every invoice save: journal and stock follow the document in the same transaction
      await syncLedgerIn(tx, tenantId, { kind: "invoice", id: created.id })
      await syncInvoiceStock(tenantId, { invoiceId: created.id }, tx)
      return created
    }, { timeout: 30_000 })

    fireWorkflowEvent(tenantId, "INVOICE_CREATED", { total: built.total, customerName: order.contact?.displayName || order.customerName, status: invoice.status, invoiceNumber: invoice.invoiceNumber }, invoice.id)
    revalidatePath("/sales/invoices")
    revalidatePath("/sales/orders")
    return { invoiceId: invoice.id, error: null }
  } catch (err) {
    return { invoiceId: null, error: await actionErrorMessage(err, "Couldn't create the invoice") }
  }
}

/** The next sales order number (SO-2026-0001…) for the new-order form. */
export async function getNextOrderNumber(): Promise<string> {
  const tenantId = await getTenantId(MODULE)
  return peekSequence(prisma, "salesOrder", tenantId, `SO-${new Date().getFullYear()}-`)
}


/* ── Order view, status and bulk actions (Phase 1 Step 3) ── */

/** The order laid out like an invoice (Standard layout, titled "Sales Order") for the screen and PDF */
export async function getOrderView(id: string): Promise<InvoiceDB | null> {
  if (!isUuid(id)) return null
  const tenantId = await getTenantId(MODULE)
  return orderAsInvoiceView(tenantId, id)
}

/** The invoice made from this order, if any (shown on the order instead of "Convert to invoice") */
export async function getOrderInvoice(id: string): Promise<{ id: string; invoiceNumber: string } | null> {
  if (!isUuid(id)) return null
  const tenantId = await getTenantId(MODULE)
  return prisma.invoice.findFirst({ where: { tenantId, status: { not: "CANCELLED" }, billTo: { path: ["salesOrderId"], equals: id } }, select: { id: true, invoiceNumber: true } })
}

const ORDER_STATUSES: SalesOrderStatus[] = ["DRAFT", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"]

async function _setOrderStatus(id: string, status: SalesOrderStatus) {
  // Cancelling is a void: managers only
  const tenantId = status === "CANCELLED" ? await getTenantManagerId(MODULE) : await getTenantWriterId(MODULE)
  if (!isUuid(id) || !ORDER_STATUSES.includes(status)) throw new Error("Sales order not found")
  const orderNumber = await prisma.$transaction(async (tx) => {
    const problem = await orderStatusProblem(tx, tenantId, id, status)
    if (problem) throw new Error(problem)
    const updated = await tx.salesOrder.update({ where: { id, tenantId }, data: { status }, select: { orderNumber: true } })
    return updated.orderNumber
  })
  if (status === "CANCELLED") await logTenantAudit(tenantId, "SALES_ORDER_CANCELLED", { target: { type: "SALES_ORDER", id }, metadata: { orderNumber } })
  revalidatePath("/sales/orders")
  return { status }
}
/** Confirm / processing / shipped / delivered / cancelled (orders don't touch the books) */
export async function setOrderStatus(...args: Parameters<typeof _setOrderStatus>) {
  return safeAction(() => _setOrderStatus(...args))
}

const bulkIds = (ids: string[]) => [...new Set(ids)].filter(isUuid).slice(0, 100)

async function _confirmOrders(ids: string[]) {
  const tenantId = await getTenantWriterId(MODULE)
  const list = bulkIds(ids)
  const { count } = await prisma.salesOrder.updateMany({ where: { tenantId, id: { in: list }, status: "DRAFT" }, data: { status: "CONFIRMED" } })
  revalidatePath("/sales/orders")
  return { done: count, skipped: list.length - count, problems: [] as string[] }
}
/** Bulk: drafts become Confirmed */
export async function confirmOrders(...args: Parameters<typeof _confirmOrders>) {
  return safeAction(() => _confirmOrders(...args))
}

async function _deleteOrders(ids: string[]) {
  await getTenantManagerId(MODULE)
  let done = 0
  const problems: string[] = []
  for (const id of bulkIds(ids)) {
    const res = await deleteOrder(id)
    if (res.error) problems.push(res.error)
    else done++
  }
  return { done, skipped: 0, problems }
}
/** Managers: deletes the chosen orders (an invoiced or delivered one is kept and reported) */
export async function deleteOrders(...args: Parameters<typeof _deleteOrders>) {
  return safeAction(() => _deleteOrders(...args))
}

async function _sendOrderEmail(id: string) {
  const tenantId = await getTenantWriterId(MODULE)
  const order = isUuid(id) ? await orderAsInvoiceView(tenantId, id) : null
  if (!order) throw new Error("Sales order not found")
  if (order.status === "CANCELLED") throw new Error("This order is cancelled, so no confirmation goes out")
  const { to } = await emailSalesDocument(order, { label: "Sales Order", intro: "Thank you for your order. Please find the order confirmation attached to this email.", dueLabel: "Expected delivery", files: await emailAttachmentsFor(tenantId, "ORDER", id) })
  await prisma.salesOrder.updateMany({ where: { id, tenantId, status: "DRAFT" }, data: { status: "CONFIRMED" } })
  revalidatePath("/sales/orders")
  return { to }
}
/** Emails the order confirmation PDF to the customer; a draft becomes Confirmed */
export async function sendOrderEmail(...args: Parameters<typeof _sendOrderEmail>) {
  return safeAction(() => _sendOrderEmail(...args))
}
