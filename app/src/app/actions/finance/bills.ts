"use server"

import { assertOpenPeriod, assertOpenPeriodIn, lockProblem } from "@/lib/period-lock"
import { releaseCreditUses } from "@/lib/credit-uses"
import { amountInBase, cancelApprovals, gate } from "@/lib/approvals"
import { takeBillOffStatement } from "@/lib/bill-statement"
import { removeDocumentAttachments } from "@/lib/attachments-server"
import { reportCaught } from "@/lib/error-reporting"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { VENDOR_CREDIT_APPLICATION_PREFIX, postToLedger } from "@/lib/ledger"
import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { pick, toRow, toRows, type PgRow } from "@/lib/pg-row"
import { computeInvoiceGstSummary, computeLineItemGst, invoiceDiscountFraction, roundMoney } from "@/lib/gst-engine"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { isUuid, errorMessage } from "@/lib/utils"

export type BillStatus = "DRAFT" | "OPEN" | "PARTIALLY_PAID" | "PAID" | "VOID"

export interface BillItem {
  id?: string
  productId?: string
  description: string
  hsnSacCode?: string
  quantity: number
  unitPrice: number
  taxPercent: number
  taxAmount: number
  lineTotal: number
}

export interface BillData {
  contactId: string
  billNumber: string
  status: BillStatus
  billDate: Date
  dueDate?: Date
  subtotal: number
  taxAmount: number
  discount: number
  total: number
  currencyCode: string
  notes?: string
  items: BillItem[]
}

/** A bill as the bills list shows it */
export type BillListRow = {
  id: string
  bill_number: string
  bill_date: string
  due_date: string | null
  status: BillStatus
  total: number
  currency_code: string
  /** Sum of the payments recorded against the bill */
  amount_paid: number
  contact: { display_name: string; company_name: string | null } | null
}

/** A bill with its lines, supplier and payments, as the bill page shows it */
export type BillDetail = {
  id: string
  contact_id: string
  bill_number: string
  bill_date: string
  due_date: string | null
  status: BillStatus
  subtotal: number
  tax_amount: number
  discount: number
  total: number
  currency_code: string
  notes: string | null
  bill_items: {
    id: string
    product_id: string | null
    description: string
    quantity: number
    unit_price: number
    tax_percent: number
    tax_amount: number
    line_total: number
  }[]
  contacts: {
    display_name: string
    email: string | null
    phone: string | null
    company_name: string | null
    pan: string | null
  }
  payments: { id: string; amount: number; payment_date: string; payment_method: string; reference: string | null }[]
}

/** Filters for the bills list (statuses, unpaid past due, bill number or supplier name) */
export type BillListFilters = { statuses?: BillStatus[]; overdue?: boolean; search?: string }

/**
 * Fetch the tenant's bills, newest first, with what has been paid on each
 */
export async function getBills(page: number = 1, limit: number = 10, filters: BillListFilters = {}): Promise<{ data: BillListRow[]; total: number }> {
  try {
    const tenantId = await getTenantId(MODULE)
    const now = new Date()
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    const search = filters.search?.trim()
    const where: Prisma.BillWhereInput = {
      tenantId,
      ...(filters.overdue ? { status: { in: ["OPEN", "PARTIALLY_PAID"] }, dueDate: { lt: today } } : filters.statuses?.length ? { status: { in: filters.statuses } } : {}),
      ...(search ? { OR: [{ billNumber: { contains: search, mode: "insensitive" } }, { contact: { displayName: { contains: search, mode: "insensitive" } } }] } : {}),
    }
    const [rows, total] = await Promise.all([
      prisma.bill.findMany({
        where,
        include: { contact: { select: { displayName: true, companyName: true } }, payments: { where: { tenantId }, select: { amount: true } } },
        orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.bill.count({ where }),
    ])
    return {
      data: rows.map(({ payments, ...b }) => ({
        ...toRow<Omit<BillListRow, "contact" | "amount_paid">>("Bill", b),
        amount_paid: roundMoney(payments.reduce((s, p) => s + Number(p.amount), 0)),
        // The supplier's name, which the list shows and searches
        contact: b.contact ? { display_name: b.contact.displayName, company_name: b.contact.companyName } : null,
      })),
      total,
    }
  } catch (err) {
    // Shown to the user as an empty list: make sure the fault reaches System Logs
    await reportCaught(err, "load bills")
    return { data: [], total: 0 }
  }
}

/** Bulk "Delete" in the bills list: drafts only (a bill with payments keeps its history); each through deleteBill */
async function _deleteDraftBills(ids: string[]) {
  const tenantId = await getTenantManagerId(MODULE)
  const wanted = ids.filter(isUuid).slice(0, 200)
  const drafts = await prisma.bill.findMany({ where: { tenantId, id: { in: wanted }, status: "DRAFT" }, select: { id: true, billNumber: true } })
  const problems: string[] = []
  let done = 0
  for (const b of drafts) {
    const { error } = await deleteBill(b.id)
    if (error) problems.push(`${b.billNumber}: ${error}`)
    else done++
  }
  return { done, skipped: wanted.length - drafts.length, problems }
}
export async function deleteDraftBills(...args: Parameters<typeof _deleteDraftBills>) {
  return safeAction(() => _deleteDraftBills(...args))
}

/* ── Read Single Bill ── */
export async function getBill(id: string): Promise<BillDetail | null> {
  if (!isUuid(id)) return null
  const tenantId = await getTenantId(MODULE)
  const b = await prisma.bill.findFirst({ where: { id, tenantId }, include: { items: true, contact: true, payments: true } })
  if (!b) return null
  return {
    ...toRow<Omit<BillDetail, "bill_items" | "contacts" | "payments">>("Bill", b),
    bill_items: toRows<BillDetail["bill_items"][number]>("BillItem", b.items),
    contacts: pick(toRow("Contact", b.contact), ["display_name", "email", "phone", "company_name", "pan"]) as BillDetail["contacts"],
    payments: toRows<BillDetail["payments"][number]>("Payment", b.payments),
  }
}

/**
 * Fetch a single bill by ID with its items
 */
export async function getBillById(id: string) {
  const tenantId = await getTenantId(MODULE)
  const b = isUuid(id) ? await prisma.bill.findFirst({ where: { id, tenantId }, include: { items: true, contact: true } }) : null
  if (!b) throw new Error("Failed to fetch bill")
  return { ...toRow<PgRow>("Bill", b), contact: toRow("Contact", b.contact), items: toRows("BillItem", b.items) }
}

/**
 * Bill lines and totals worked out on the server (the GST engine the form
 * uses). The form doesn't send its supply type, and intra/inter-state
 * rounding can differ by a paisa, so the variant closest to the form's total
 * is kept.
 */
function billFigures(items: BillItem[], discount: number, formTotal?: number) {
  if (!Array.isArray(items) || items.length === 0) throw new Error("Add at least one line item")
  const d = Number(discount || 0)
  if (!Number.isFinite(d) || d < 0) throw new Error("Discount must be zero or more")
  const gross = items.reduce((sum, it) => sum + Number(it.quantity) * Number(it.unitPrice), 0)
  if (d > gross + 0.005) throw new Error("The discount can't be more than the total of the lines")
  // The discount comes off before tax, as on invoices
  const fraction = invoiceDiscountFraction(items.map((it) => ({ qty: Number(it.quantity), unitPrice: Number(it.unitPrice) })), d, "FIXED")
  const variants = (["intra", "inter"] as const).map((supply) => {
    const lines = items.map((it, i) => {
      const q = Number(it.quantity), p = Number(it.unitPrice), t = Number(it.taxPercent ?? 0)
      if (!Number.isFinite(q) || q <= 0) throw new Error(`Line ${i + 1}: quantity must be more than 0`)
      if (!Number.isFinite(p) || p < 0) throw new Error(`Line ${i + 1}: price must be zero or more`)
      if (!Number.isFinite(t) || t < 0 || t > 100) throw new Error(`Line ${i + 1}: tax must be between 0 and 100%`)
      const g = computeLineItemGst(q, p, t, supply, fraction)
      return { ...it, quantity: q, unitPrice: p, taxPercent: t, taxAmount: g.totalTaxAmount, lineTotal: g.lineTotal }
    })
    const sum = computeInvoiceGstSummary(lines.map((l) => ({ qty: l.quantity, unitPrice: l.unitPrice, gstRate: l.taxPercent })), supply, d, "FIXED")
    return { lines, subtotal: sum.subtotal, taxAmount: sum.totalTax, discount: d, total: sum.grandTotal }
  })
  return variants.reduce((best, v) => (Math.abs(v.total - Number(formTotal ?? v.total)) < Math.abs(best.total - Number(formTotal ?? best.total)) ? v : best))
}

const billItemRows = (billId: string, lines: BillItem[]) =>
  lines.map((item) => ({
    billId,
    productId: item.productId || null,
    description: item.description,
    hsnSacCode: item.hsnSacCode || null,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    taxPercent: item.taxPercent,
    taxAmount: item.taxAmount,
    lineTotal: item.lineTotal,
    // bill_items has no default id in the live database
    id: crypto.randomUUID(),
  }))

import { recordContactTransaction } from "@/lib/contact-ledger"
import { createNotification } from "@/app/actions/notifications"
import { logTenantAudit } from "@/lib/tenant-audit"
import { safeAction } from "@/lib/safe-action"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "finance" as const

/**
 * Create a new vendor bill
 */
async function _createBill(data: BillData) {
  const tenantId = await getTenantWriterId(MODULE)
  if (!data.billNumber?.trim()) throw new Error("Enter the supplier's bill number.")

  if (data.contactId && !(await prisma.contact.count({ where: { id: data.contactId, tenantId } }))) {
    throw new Error("Vendor not found")
  }
  await assertTenantRefs(tenantId, { product: data.items.map((i) => i.productId) })
  await assertOpenPeriod(tenantId, data.billDate || new Date())
  const fig = billFigures(data.items, data.discount, data.total)
  data = { ...data, subtotal: fig.subtotal, taxAmount: fig.taxAmount, discount: fig.discount, total: fig.total }

  // Opened straight away: the business's approval rule may say it waits as a draft first
  const opening = data.status !== "DRAFT" && data.status !== "VOID"
  const amountForRule = opening ? await amountInBase(tenantId, fig.total, data.currencyCode, null) : null
  const submittedBy = opening ? (await getCurrentUser())?.id ?? null : null
  let waiting = false
  // Header and lines together
  const created = await prisma.$transaction(async (tx) => {
    const b = await tx.bill.create({
      data: {
        tenantId,
        contactId: data.contactId,
        billNumber: data.billNumber,
        status: data.status,
        billDate: data.billDate,
        dueDate: data.dueDate ?? null,
        subtotal: fig.subtotal,
        taxAmount: fig.taxAmount,
        discount: fig.discount,
        total: fig.total,
        currencyCode: data.currencyCode,
        notes: data.notes ?? null,
      },
    })
    await tx.billItem.createMany({ data: billItemRows(b.id, fig.lines) })
    if (opening && (await gate(tx, { tenantId, docType: "BILL", docId: b.id, amount: amountForRule, submittedBy })) === "WAITING") {
      waiting = true
      return tx.bill.update({ where: { id: b.id }, data: { status: "DRAFT" } })
    }
    return b
  })
  if (waiting) data = { ...data, status: "DRAFT" }
  const bill = toRow<PgRow>("Bill", created)

  // Create notification for bill creation
  try {
    const user = await getCurrentUser()
    if (user) {
        await createNotification({
            type: "bill",
            title: "New Purchase Bill",
            description: `Bill ${data.billNumber} for ${data.total} ${data.currencyCode} has been created.`,
            link: `/finance/bills/${bill.id}`,
            userId: user.id,
            tenantId: tenantId,
        })
    }
  } catch (e) {
    await reportCaught(e, "bill created: notify", { tenantId, billId: bill.id })
  }

  // 3. LEDGER INTEGRATION (AP)
  if (data.status !== "DRAFT") {
    try {
        await recordContactTransaction(tenantId, {
            contactId: data.contactId,
            type: "INVOICE", // Technically a Vendor Invoice
            amount: -Math.abs(data.total), // Credit to vendor (we owe them more)
            referenceId: bill.id,
            description: `Bill ${data.billNumber} created`,
            date: data.billDate
        })
    } catch (ledgerError) {
        await reportCaught(ledgerError, "bill created: supplier ledger entry", { tenantId })
    }
  }

  await postToLedger(tenantId, { kind: "bill", id: bill.id })

  revalidatePath("/finance/bills")
  revalidatePath("/finance/payable")
  return bill
}

/**
 * Update an existing bill
 */
async function _updateBill(id: string, data: Partial<BillData>) {
  const tenantId = await getTenantWriterId(MODULE)
  if (data.billNumber !== undefined && !data.billNumber.trim()) throw new Error("Enter the supplier's bill number.")

  if (data.contactId && !(await prisma.contact.count({ where: { id: data.contactId, tenantId } }))) {
    throw new Error("Vendor not found")
  }
  if (data.items) await assertTenantRefs(tenantId, { product: data.items.map((i) => i.productId) })
  // Read before the transaction (the main client inside one waits for a second connection): the amount the approval
  // rule is checked against, in the business's currency, and who is asking
  const pre = await prisma.bill.findFirst({ where: { id, tenantId }, select: { discount: true, total: true, currencyCode: true, exchangeRate: true } })
  const preTotal = data.items ? billFigures(data.items, data.discount ?? Number(pre?.discount ?? 0), data.total).total : Number(pre?.total ?? 0)
  // A new currency has no locked rate yet: today's
  const currencyChanges = !!pre && data.currencyCode !== undefined && data.currencyCode !== pre.currencyCode
  const amountForRule = pre ? await amountInBase(tenantId, preTotal, data.currencyCode ?? pre.currencyCode, currencyChanges ? null : pre.exchangeRate) : null
  const submittedBy = (await getCurrentUser())?.id ?? null

  let backToDraft = false
  await prisma.$transaction(async (tx) => {
    const existing = await tx.bill.findFirst({ where: { id, tenantId }, select: { discount: true, billDate: true, status: true, total: true, contactId: true, currencyCode: true, exchangeRate: true, _count: { select: { payments: true } } } })
    if (!existing) throw new Error("Bill not found")
    await assertOpenPeriodIn(tx, tenantId, existing.billDate, data.billDate)
    // New lines → totals from the server; header-only edits keep the saved totals
    const fig = data.items ? billFigures(data.items, data.discount ?? Number(existing.discount), data.total) : null
    if (fig) Object.assign(data, { subtotal: fig.subtotal, taxAmount: fig.taxAmount, discount: fig.discount, total: fig.total })
    // A new amount or vendor starts approval again; an open bill that now needs approving goes back to draft
    const changed = (fig && fig.total !== Number(existing.total)) || (data.contactId !== undefined && data.contactId !== existing.contactId) || (data.currencyCode !== undefined && data.currencyCode !== existing.currencyCode)
    if (changed) await cancelApprovals(tx, tenantId, "BILL", id, true)
    const nextStatus = data.status ?? existing.status
    if (nextStatus !== "DRAFT" && nextStatus !== "VOID" && (changed || existing.status === "DRAFT")) {
      if ((await gate(tx, { tenantId, docType: "BILL", docId: id, amount: amountForRule, submittedBy })) === "WAITING") {
        if (existing._count.payments > 0) throw new Error("This change needs approval, but the bill already has payments. Remove them first, or keep the amount, vendor and currency.")
        if (existing.status !== "DRAFT") backToDraft = true
        data.status = "DRAFT"
      }
    }
    await tx.bill.update({
      where: { id },
      data: {
        contactId: data.contactId,
        billNumber: data.billNumber,
        status: data.status,
        billDate: data.billDate,
        dueDate: data.dueDate,
        notes: data.notes,
        currencyCode: data.currencyCode,
        ...(fig ? { subtotal: fig.subtotal, taxAmount: fig.taxAmount, discount: fig.discount, total: fig.total } : {}),
      },
    })
    if (fig) {
      await tx.billItem.deleteMany({ where: { billId: id } })
      await tx.billItem.createMany({ data: billItemRows(id, fig.lines) })
    }
  })

  await postToLedger(tenantId, { kind: "bill", id })
  // Back to draft for approval: off the supplier's statement until it opens again
  if (backToDraft) await takeBillOffStatement(tenantId, id)

  revalidatePath("/finance/bills")
  revalidatePath(`/finance/bills/${id}`)
  revalidatePath("/finance/payable")

  // ─── LEDGER INTEGRATION (AP) ───
  if (data.status !== "DRAFT" && data.contactId) {
    try {
        const newTotal = -Math.abs(data.total || 0)
        
        const entry = await prisma.ledgerEntry.findFirst({
            where: { referenceId: id, tenantId }
        })

        if (entry) {
            const oldAmount = Number(entry.amount)
            if (entry.contactId !== data.contactId) {
                // Vendor changed: take the old amount off the previous vendor and post the new total to the new one
                await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
                    await tx.contact.update({
                        where: { id: entry.contactId, tenantId },
                        data: { balance: { decrement: oldAmount } }
                    })
                    await tx.contact.update({
                        where: { id: data.contactId, tenantId },
                        data: { balance: { increment: newTotal } }
                    })
                    await tx.ledgerEntry.update({
                        where: { id: entry.id },
                        data: { amount: newTotal, contactId: data.contactId }
                    })
                })
            } else if (newTotal !== oldAmount) {
                await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
                    await tx.contact.update({
                        where: { id: entry.contactId, tenantId },
                        data: { balance: { increment: newTotal - oldAmount } }
                    })
                    await tx.ledgerEntry.update({
                        where: { id: entry.id },
                        data: { amount: newTotal }
                    })
                })
            }
        } else {
            // Create if missing
            await recordContactTransaction(tenantId, {
                contactId: data.contactId,
                type: "INVOICE",
                amount: newTotal,
                referenceId: id,
                description: `Bill ${data.billNumber} updated`,
                date: data.billDate || new Date()
            })
        }
    } catch (ledgerError) {
        await reportCaught(ledgerError, "bill updated: supplier ledger entry", { tenantId })
    }
  }
}

/**
 * Delete a bill
 */
export async function deleteBill(id: string): Promise<{ error: string | null }> {
  try {
    const tenantId = await getTenantManagerId(MODULE)
    const billInfo = await prisma.bill.findFirst({ where: { id, tenantId }, select: { billNumber: true, billDate: true } })
    // Its payments are deleted with it (cascade); their journals are voided after
    const billPayments = await prisma.payment.findMany({ where: { billId: id, tenantId }, select: { id: true, paymentDate: true, reference: true, amount: true, contactId: true } })
    const paymentIds: string[] = billPayments.map((p) => p.id)
    const locked = await lockProblem(tenantId, billInfo?.billDate, ...billPayments.map((p) => p.paymentDate))
    if (locked) return { error: locked }

    // The bill goes (its payments with it); vendor credits used on it get those amounts back
    const count = await prisma.$transaction(async (tx) => {
      const { count } = await tx.bill.deleteMany({ where: { id, tenantId } })
      if (count) await releaseCreditUses(tx, tenantId, billPayments)
      if (count) await cancelApprovals(tx, tenantId, "BILL", id)
      return count
    })
    if (count === 0) return { error: "Bill not found" }

    // ─── LEDGER INTEGRATION (AP) ───
    try {
        const entry = await prisma.ledgerEntry.findFirst({
            where: { referenceId: id, tenantId }
        })
        
        if (entry) {
            await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
                // Adjust balance: CurrentBalance - EntryAmount
                // Since Bill amount was negative, decrementing it will increase the balance back.
                await tx.contact.update({
                    where: { id: entry.contactId },
                    data: { balance: { decrement: entry.amount } }
                })
                // Delete entry
                await tx.ledgerEntry.delete({ where: { id: entry.id } })
            })
        }
    } catch (ledgerError) {
        await reportCaught(ledgerError, "bill deleted: supplier ledger cleanup", { tenantId })
    }

    await postToLedger(tenantId, { kind: "bill", id })
    for (const paymentId of paymentIds) await postToLedger(tenantId, { kind: "payment", id: paymentId })
    await logTenantAudit(tenantId, "BILL_DELETED", { target: { type: "BILL", id }, metadata: { billNumber: billInfo?.billNumber ?? null, paymentsRemoved: paymentIds.length } })
    await removeDocumentAttachments(tenantId, "BILL", id)

    revalidatePath("/finance/bills")
    revalidatePath("/finance/payable")
    return { error: null }
  } catch (err) {
    return { error: errorMessage(err) || "Failed to delete bill" }
  }
}

/**
 * Update bill status manually
 */
async function _updateBillStatus(id: string, status: BillStatus) {
  const tenantId = await getTenantManagerId(MODULE)
  // Voiding or reopening a bill re-posts its journal, and its payments' journals follow it
  const current = await prisma.bill.findFirst({ where: { id, tenantId }, select: { billDate: true, status: true, total: true, currencyCode: true, exchangeRate: true, payments: { select: { paymentDate: true, reference: true } } } })
  await assertOpenPeriod(tenantId, current?.billDate, ...(current?.payments ?? []).map((p) => p.paymentDate))
  if (status === "VOID" && current?.payments.some((p) => p.reference?.startsWith(VENDOR_CREDIT_APPLICATION_PREFIX))) {
    throw new Error("A vendor credit was used on this bill. Delete that use (under Payments) first, so the credit gets it back.")
  }
  // Out of draft: the business's approval rule may need it approved first (the request stays open)
  if (current?.status === "DRAFT" && status !== "DRAFT" && status !== "VOID") {
    const amount = await amountInBase(tenantId, Number(current.total), current.currencyCode, current.exchangeRate)
    if ((await gate(prisma, { tenantId, docType: "BILL", docId: id, amount, submittedBy: (await getCurrentUser())?.id ?? null })) === "WAITING") {
      throw new Error("This bill needs approval first. It's waiting in Approvals and opens once approved.")
    }
  }

  if (status === "VOID") await cancelApprovals(prisma, tenantId, "BILL", id)
  const { count } = await prisma.bill.updateMany({ where: { id, tenantId }, data: { status } })
  if (count === 0) {
    throw new Error("Failed to update bill status")
  }
  await postToLedger(tenantId, { kind: "bill", id })

  revalidatePath("/finance/bills")
  revalidatePath(`/finance/bills/${id}`)
}

/**
 * Fetch vendors for the bill form
 */
export async function getVendors(limit: number = 100) {
  const tenantId = await getTenantId(MODULE)
  const where = { tenantId, isActive: true }
  const [rows, total] = await Promise.all([
    prisma.contact.findMany({ where, orderBy: { displayName: "asc" }, take: limit }),
    prisma.contact.count({ where }),
  ])
  return { data: rows.map((c) => pick(toRow("Contact", c), ["id", "display_name", "company_name", "pan", "type"])), total }
}

/**
 * Fetch products for the bill form
 */
export async function getProducts(limit: number = 100) {
  const tenantId = await getTenantId(MODULE)

  // Prisma knows the live column mapping (the raw "unit_price" select failed on the live table)
  const where = { tenantId, isActive: true }
  const [rows, total] = await Promise.all([
    prisma.product.findMany({
      where,
      select: { id: true, name: true, sku: true, unitPrice: true, hsnSacCode: true },
      orderBy: { name: "asc" },
      take: limit,
    }),
    prisma.product.count({ where }),
  ])
  const data = rows.map((p: { id: string; name: string; sku: string | null; unitPrice: unknown; hsnSacCode: string | null }) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    unit_price: Number(p.unitPrice || 0),
    hsn_sac_code: p.hsnSacCode,
  }))
  return { data, total }
}

/* Exported as ActionResult (safeAction): the screen shows the real message; the client calls unwrap() */
export async function updateBillStatus(...args: Parameters<typeof _updateBillStatus>) {
    return safeAction(() => _updateBillStatus(...args))
}

/* ActionResult (safeAction): the bill form shows the real message; it calls unwrap() */
export async function createBill(...args: Parameters<typeof _createBill>) {
    return safeAction(() => _createBill(...args))
}
export async function updateBill(...args: Parameters<typeof _updateBill>) {
    return safeAction(() => _updateBill(...args))
}
