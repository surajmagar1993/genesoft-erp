"use server"

import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { isUuid } from "@/lib/utils"
import { reportCaught } from "@/lib/error-reporting"
import { roundMoney } from "@/lib/gst-engine"
import { getExchangeRate } from "@/lib/exchange-rates"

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
  /** Null when a foreign invoice's rate couldn't be found (the total would be wrong) */
  overdueAmount: number | null
  currency: string
}

export interface CustomerLedgerData {
  entries: LedgerEntry[]
  summary: LedgerSummary
  /** True for a member without Sales or Finance access: no entries or amounts */
  restricted?: boolean
}

const allowed = (modules: Parameters<typeof getTenantId>[0]) => getTenantId(modules).then((id) => id, () => null)

/** Rate from a document's currency to the business's: the one locked when it was posted, else today's; null if neither is known */
async function toBaseRate(currency: string, base: string, stored: unknown): Promise<number | null> {
  if (currency === base) return 1
  if (stored != null) return Number(stored)
  try {
    return await getExchangeRate(currency, base)
  } catch (error) {
    await reportCaught(error, "customer page: exchange rate", { currency, base })
    return null
  }
}

/**
 * Fetches the ledger history for a specific customer, structured for the UI.
 */
export async function getCustomerLedger(contactId: string): Promise<CustomerLedgerData> {
  const tenantId = await getTenantId(MODULE)
  // The statement lists invoices, payments and amounts: Sales or Finance access, not CRM alone
  if (!(await allowed(["sales", "finance"]))) {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } })
    return { entries: [], restricted: true, summary: { totalInvoiced: 0, totalPaid: 0, outstandingBalance: 0, overdueAmount: 0, currency: tenant?.currencyCode ?? "" } }
  }
  const now = new Date()
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))

  const [dbEntries, tenant, lateInvoices] = await Promise.all([
    prisma.ledgerEntry.findMany({
      where: { contactId, tenantId },
      // Oldest first: the running balance is worked out below in date order (the stored one is as of saving,
      // which is wrong for back-dated entries)
      orderBy: [{ date: "asc" }, { createdAt: "asc" }]
    }),
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { currencyCode: true }
    }),
    // Unpaid invoices past their due date (what's still owed on each, after payments); proformas never reach the statement
    prisma.invoice.findMany({
      where: { tenantId, contactId, type: { not: "PROFORMA" }, status: { in: ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"] }, dueDate: { lt: today } },
      select: { total: true, currencyCode: true, exchangeRate: true, payments: { where: { tenantId }, select: { amount: true } } },
    }),
  ])

  if (!tenant) throw new Error("Tenant not found")

  // The statement shows document numbers, not database ids
  const ids = [...new Set(dbEntries.map((e) => e.referenceId).filter((x): x is string => !!x))]
  const [invoiceRefs, paymentRefs, creditRefs] = ids.length
    ? await Promise.all([
        prisma.invoice.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, invoiceNumber: true } }),
        // Payment ids are cuids, credit note ids uuids
        prisma.payment.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, reference: true, invoice: { select: { invoiceNumber: true } } } }),
        prisma.creditNote.findMany({ where: { tenantId, id: { in: ids.filter(isUuid) } }, select: { id: true, creditNoteNumber: true } }),
      ])
    : [[], [], []]
  const refs = new Map<string, string>([
    ...invoiceRefs.map((i) => [i.id, i.invoiceNumber] as [string, string]),
    ...paymentRefs.map((p) => [p.id, p.reference || (p.invoice ? `Payment for ${p.invoice.invoiceNumber}` : "Payment")] as [string, string]),
    ...creditRefs.map((c) => [c.id, c.creditNoteNumber] as [string, string]),
  ])

  // Map to UI format, with the running balance in date order; then newest first
  let running = 0
  const entries: LedgerEntry[] = dbEntries.map((e) => {
    const amount = Number(e.amount)
    running = roundMoney(running + amount)
    return {
      id: e.id,
      date: e.date.toISOString(),
      type: e.type as LedgerEntryType,
      reference: (e.referenceId && refs.get(e.referenceId)) || "—",
      description: e.description || "",
      debit: amount > 0 ? amount : 0,
      credit: amount < 0 ? Math.abs(amount) : 0,
      balance: running,
      currency_code: e.currencyCode,
    }
  }).reverse()

  // Calculate summary
  const latestBalance = entries.length > 0 ? entries[0].balance : 0
  // In the business's currency: a foreign invoice at the rate locked when it was posted
  let overdue: number | null = 0
  for (const inv of lateInvoices) {
    const due = Math.max(0, Number(inv.total) - inv.payments.reduce((s, p) => s + Number(p.amount), 0))
    const rate = await toBaseRate(inv.currencyCode, tenant.currencyCode, inv.exchangeRate)
    if (rate === null) { overdue = null; break }
    overdue += due * rate
  }

  return {
    entries,
    summary: {
      totalInvoiced: entries.reduce((acc, e) => acc + e.debit, 0),
      totalPaid: entries.reduce((acc, e) => acc + e.credit, 0),
      outstandingBalance: latestBalance,
      // It used to be always 0
      overdueAmount: overdue === null ? null : roundMoney(overdue),
      currency: tenant.currencyCode, // Base Currency
    }
  }
}


/* ── Customer transactions (customer page → Transactions tab) ── */

export interface CustomerTransactionRow {
  id: string
  /** Where the row opens; none for a payment not linked to an invoice */
  href: string | null
  number: string
  date: string
  status: string
  total: number
  currency: string
  /** Due date (invoices), valid-until (quotes), expected date (orders) */
  due?: string | null
  /** The invoice a payment or credit note belongs to */
  detail?: string
  /** What's still open: credit note remaining balance */
  open?: number
}

/** Sections the member's module access doesn't cover are null (not shown) */
export interface CustomerTransactions {
  invoices: CustomerTransactionRow[] | null
  quotes: CustomerTransactionRow[] | null
  orders: CustomerTransactionRow[] | null
  payments: CustomerTransactionRow[] | null
  creditNotes: CustomerTransactionRow[] | null
  /** Credit notes issued and not yet used, in the business's currency (null without access) */
  unusedCredits: number | null
}

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null)

/** The customer's newest documents of each kind (25 of each), for their page; each kind only with its module's access */
export async function getCustomerTransactions(contactId: string): Promise<CustomerTransactions> {
  const empty: CustomerTransactions = { invoices: null, quotes: null, orders: null, payments: null, creditNotes: null, unusedCredits: null }
  if (!isUuid(contactId)) return empty
  // The page itself needs one of these (as the statement does)
  const tenantId = await getTenantId(MODULE)
  const [sales, money] = await Promise.all([allowed("sales"), allowed(["sales", "finance"])])
  const where = { tenantId, contactId }
  const take = 25
  const none = Promise.resolve(null)
  try {
    const [invoices, quotes, orders, payments, creditNotes, credits, tenant] = await Promise.all([
      sales ? prisma.invoice.findMany({ where, orderBy: { invoiceDate: "desc" }, take, select: { id: true, invoiceNumber: true, invoiceDate: true, dueDate: true, status: true, total: true, type: true, currencyCode: true } }) : none,
      sales ? prisma.quote.findMany({ where, orderBy: { quoteDate: "desc" }, take, select: { id: true, quoteNumber: true, quoteDate: true, validUntil: true, status: true, total: true, currencyCode: true } }) : none,
      sales ? prisma.salesOrder.findMany({ where, orderBy: { orderDate: "desc" }, take, select: { id: true, orderNumber: true, orderDate: true, expectedDate: true, status: true, total: true, currencyCode: true } }) : none,
      money ? prisma.payment.findMany({ where: { ...where, type: "INBOUND" }, orderBy: { paymentDate: "desc" }, take, select: { id: true, reference: true, paymentDate: true, amount: true, paymentMethod: true, currencyCode: true, invoice: { select: { id: true, invoiceNumber: true } } } }) : none,
      money ? prisma.creditNote.findMany({ where, orderBy: { issueDate: "desc" }, take, select: { id: true, creditNoteNumber: true, issueDate: true, status: true, total: true, remainingBalance: true, currencyCode: true, invoice: { select: { invoiceNumber: true } } } }) : none,
      money ? prisma.creditNote.findMany({ where: { ...where, status: "ISSUED" }, select: { remainingBalance: true, currencyCode: true, exchangeRate: true } }) : none,
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
    ])
    const base = tenant?.currencyCode ?? ""
    let unused: number | null = 0
    for (const c of credits ?? []) {
      const rate = await toBaseRate(c.currencyCode, base, c.exchangeRate)
      if (rate === null) { unused = null; break }
      unused += Number(c.remainingBalance) * rate
    }
    return {
      invoices: invoices?.map((i) => ({ id: i.id, href: `/sales/invoices/${i.id}`, number: i.invoiceNumber + (i.type === "PROFORMA" ? " (proforma)" : ""), date: iso(i.invoiceDate)!, due: iso(i.dueDate), status: i.status, total: Number(i.total), currency: i.currencyCode })) ?? null,
      quotes: quotes?.map((q) => ({ id: q.id, href: `/sales/quotes/${q.id}`, number: q.quoteNumber, date: iso(q.quoteDate)!, due: iso(q.validUntil), status: q.status, total: Number(q.total), currency: q.currencyCode })) ?? null,
      orders: orders?.map((o) => ({ id: o.id, href: `/sales/orders/${o.id}`, number: o.orderNumber, date: iso(o.orderDate)!, due: iso(o.expectedDate), status: o.status, total: Number(o.total), currency: o.currencyCode })) ?? null,
      payments: payments?.map((p) => ({ id: p.id, href: p.invoice ? `/sales/invoices/${p.invoice.id}` : null, number: p.reference || p.invoice?.invoiceNumber || "Payment", date: iso(p.paymentDate)!, status: p.paymentMethod, total: Number(p.amount), currency: p.currencyCode, detail: p.invoice ? `For ${p.invoice.invoiceNumber}` : "Not linked to an invoice" })) ?? null,
      creditNotes: creditNotes?.map((c) => ({ id: c.id, href: `/sales/credit-notes/${c.id}`, number: c.creditNoteNumber, date: iso(c.issueDate)!, status: c.status, total: Number(c.total), currency: c.currencyCode, open: Number(c.remainingBalance), detail: c.invoice ? `Against ${c.invoice.invoiceNumber}` : undefined })) ?? null,
      // In the business's currency: a foreign credit note at the rate locked when it was posted
      // null: no access, or a rate couldn't be found (both show "—")
      unusedCredits: credits && unused !== null ? roundMoney(unused) : null,
    }
  } catch (error) {
    // Shown as empty lists: make sure the fault reaches System Logs
    await reportCaught(error, "getCustomerTransactions", { contactId })
    // Empty (not hidden) where the member has access: a failure isn't an access problem
    const list = (ok: unknown) => (ok ? [] : null)
    return { invoices: list(sales), quotes: list(sales), orders: list(sales), payments: list(money), creditNotes: list(money), unusedCredits: money ? 0 : null }
  }
}
