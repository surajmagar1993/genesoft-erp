"use server"

import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { isUuid } from "@/lib/utils"
import { reportCaught } from "@/lib/error-reporting"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = ["crm", "sales", "finance"] as const

export type LedgerEntryType = "INVOICE" | "PAYMENT" | "CREDIT_NOTE" | "REFUND" | "OPENING_BALANCE"

export interface LedgerEntry {
  id: string
  date: string
  type: LedgerEntryType
  reference: string
  description: string
  debit: number
  credit: number
  balance: number
  currency_code: string
}

export interface LedgerSummary {
  totalInvoiced: number
  totalPaid: number
  outstandingBalance: number
  overdueAmount: number
  currency: string
}

export interface CustomerLedgerData {
  entries: LedgerEntry[]
  summary: LedgerSummary
}

/**
 * Fetches the ledger history for a specific customer, structured for the UI.
 */
export async function getCustomerLedger(contactId: string): Promise<CustomerLedgerData> {
  const tenantId = await getTenantId(MODULE)
  const now = new Date()
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))

  const [dbEntries, tenant, lateInvoices] = await Promise.all([
    prisma.ledgerEntry.findMany({
      where: { contactId, tenantId },
      // Same-day entries in the order they were recorded: the newest carries the running balance
      orderBy: [{ date: "desc" }, { createdAt: "desc" }]
    }),
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { currencyCode: true }
    }),
    // Unpaid invoices past their due date (what's still owed on each, after payments)
    prisma.invoice.findMany({
      where: { tenantId, contactId, status: { in: ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"] }, dueDate: { lt: today } },
      select: { total: true, payments: { where: { tenantId }, select: { amount: true } } },
    }),
  ])

  if (!tenant) throw new Error("Tenant not found")

  // The statement shows document numbers, not database ids
  const ids = [...new Set(dbEntries.map((e) => e.referenceId).filter((x): x is string => !!x))]
  const [invoiceRefs, paymentRefs, creditRefs] = ids.length
    ? await Promise.all([
        prisma.invoice.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, invoiceNumber: true } }),
        prisma.payment.findMany({ where: { tenantId, id: { in: ids.filter(isUuid) } }, select: { id: true, reference: true, invoice: { select: { invoiceNumber: true } } } }),
        prisma.creditNote.findMany({ where: { tenantId, id: { in: ids.filter(isUuid) } }, select: { id: true, creditNoteNumber: true } }),
      ])
    : [[], [], []]
  const refs = new Map<string, string>([
    ...invoiceRefs.map((i) => [i.id, i.invoiceNumber] as [string, string]),
    ...paymentRefs.map((p) => [p.id, p.reference || (p.invoice ? `Payment for ${p.invoice.invoiceNumber}` : "Payment")] as [string, string]),
    ...creditRefs.map((c) => [c.id, c.creditNoteNumber] as [string, string]),
  ])

  // Map to UI format
  const entries: LedgerEntry[] = dbEntries.map((e) => {
    const amount = Number(e.amount)
    return {
      id: e.id,
      date: e.date.toISOString(),
      type: e.type as LedgerEntryType,
      reference: (e.referenceId && refs.get(e.referenceId)) || "—",
      description: e.description || "",
      debit: amount > 0 ? amount : 0,
      credit: amount < 0 ? Math.abs(amount) : 0,
      balance: Number(e.balance),
      currency_code: e.currencyCode,
    }
  })

  // Calculate summary
  const latestBalance = entries.length > 0 ? entries[0].balance : 0
  const overdue = lateInvoices.reduce((sum, inv) => sum + Math.max(0, Number(inv.total) - inv.payments.reduce((s, p) => s + Number(p.amount), 0)), 0)

  return {
    entries,
    summary: {
      totalInvoiced: entries.reduce((acc, e) => acc + e.debit, 0),
      totalPaid: entries.reduce((acc, e) => acc + e.credit, 0),
      outstandingBalance: latestBalance,
      // It used to be always 0
      overdueAmount: Math.round(overdue * 100) / 100,
      currency: tenant.currencyCode, // Base Currency
    }
  }
}


/* ── Customer transactions (customer page → Transactions tab) ── */

export interface CustomerTransactionRow {
  id: string
  number: string
  date: string
  status: string
  total: number
  /** Due date (invoices), valid-until (quotes), expected date (orders) */
  due?: string | null
  /** Payment method, or the invoice a credit note was raised against */
  detail?: string
  /** What's still open: credit note remaining balance */
  open?: number
}

export interface CustomerTransactions {
  invoices: CustomerTransactionRow[]
  quotes: CustomerTransactionRow[]
  orders: CustomerTransactionRow[]
  payments: CustomerTransactionRow[]
  creditNotes: CustomerTransactionRow[]
  /** Credit notes issued and not yet used */
  unusedCredits: number
}

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null)

/** The customer's newest documents of each kind (25 of each), for their page */
export async function getCustomerTransactions(contactId: string): Promise<CustomerTransactions> {
  const empty: CustomerTransactions = { invoices: [], quotes: [], orders: [], payments: [], creditNotes: [], unusedCredits: 0 }
  if (!isUuid(contactId)) return empty
  const tenantId = await getTenantId(MODULE)
  const where = { tenantId, contactId }
  const take = 25
  try {
    const [invoices, quotes, orders, payments, creditNotes, credits] = await Promise.all([
      prisma.invoice.findMany({ where, orderBy: { invoiceDate: "desc" }, take, select: { id: true, invoiceNumber: true, invoiceDate: true, dueDate: true, status: true, total: true, type: true } }),
      prisma.quote.findMany({ where, orderBy: { quoteDate: "desc" }, take, select: { id: true, quoteNumber: true, quoteDate: true, validUntil: true, status: true, total: true } }),
      prisma.salesOrder.findMany({ where, orderBy: { orderDate: "desc" }, take, select: { id: true, orderNumber: true, orderDate: true, expectedDate: true, status: true, total: true } }),
      prisma.payment.findMany({ where: { ...where, type: "INBOUND" }, orderBy: { paymentDate: "desc" }, take, select: { id: true, reference: true, paymentDate: true, amount: true, paymentMethod: true, invoice: { select: { id: true, invoiceNumber: true } } } }),
      prisma.creditNote.findMany({ where, orderBy: { issueDate: "desc" }, take, select: { id: true, creditNoteNumber: true, issueDate: true, status: true, total: true, remainingBalance: true, invoice: { select: { invoiceNumber: true } } } }),
      prisma.creditNote.aggregate({ where: { ...where, status: "ISSUED" }, _sum: { remainingBalance: true } }),
    ])
    return {
      invoices: invoices.map((i) => ({ id: i.id, number: i.invoiceNumber + (i.type === "PROFORMA" ? " (proforma)" : ""), date: iso(i.invoiceDate)!, due: iso(i.dueDate), status: i.status, total: Number(i.total) })),
      quotes: quotes.map((q) => ({ id: q.id, number: q.quoteNumber, date: iso(q.quoteDate)!, due: iso(q.validUntil), status: q.status, total: Number(q.total) })),
      orders: orders.map((o) => ({ id: o.id, number: o.orderNumber, date: iso(o.orderDate)!, due: iso(o.expectedDate), status: o.status, total: Number(o.total) })),
      payments: payments.map((p) => ({ id: p.invoice?.id ?? p.id, number: p.reference || p.invoice?.invoiceNumber || "Payment", date: iso(p.paymentDate)!, status: p.paymentMethod, total: Number(p.amount), detail: p.invoice ? `For ${p.invoice.invoiceNumber}` : undefined })),
      creditNotes: creditNotes.map((c) => ({ id: c.id, number: c.creditNoteNumber, date: iso(c.issueDate)!, status: c.status, total: Number(c.total), open: Number(c.remainingBalance), detail: c.invoice ? `Against ${c.invoice.invoiceNumber}` : undefined })),
      unusedCredits: Number(credits._sum.remainingBalance ?? 0),
    }
  } catch (error) {
    // Shown as empty lists: make sure the fault reaches System Logs
    await reportCaught(error, "getCustomerTransactions", { contactId })
    return empty
  }
}
