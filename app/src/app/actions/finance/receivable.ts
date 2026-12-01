"use server"

import { roundMoney } from "@/lib/gst-engine"
import { businessToday } from "@/lib/attendance"
import { ageingByCustomer, openInvoicesAsOf } from "@/lib/report-receivables"
import { getTenantId } from "@/lib/get-tenant-id"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "finance" as const

export interface ReceivableSummary {
  totalOutstanding: number
  totalOverdue: number
  /** 30-day steps: Current (not due yet), 1–30, 31–60, 61–90, Over 90 days past due */
  agingBuckets: { label: string; value: number }[]
  /** The business's currency (every amount is converted to it) */
  currency: string
  /** Foreign-currency invoices left out because their rate isn't known */
  unconverted: number
}

export interface DebtorSummary {
  contactId: string
  displayName: string
  totalOwed: number
  overdue: number
  lastInvoiceDate: string | null
}

/**
 * What customers owe today (the business's calendar day), from the same source as the AR ageing
 * reports (openInvoicesAsOf): issued invoices only, after payments, in the business's currency.
 */
export async function getReceivableSummary(): Promise<ReceivableSummary> {
  const tenantId = await getTenantId(MODULE)
  const { today } = await businessToday(tenantId)
  const { rows, base, unconverted } = await openInvoicesAsOf(tenantId, today)
  const ageing = ageingByCustomer(rows, 30)
  return {
    totalOutstanding: ageing.total,
    totalOverdue: roundMoney(rows.filter((r) => r.daysPastDue > 0).reduce((s, r) => s + r.balance, 0)),
    agingBuckets: ageing.labels.map((label, i) => ({ label, value: ageing.totals[i] })),
    currency: base,
    unconverted,
  }
}

/** Customers who owe the most today, with how much of it is overdue */
export async function getTopDebtors(limit = 10): Promise<DebtorSummary[]> {
  const tenantId = await getTenantId(MODULE)
  const { today } = await businessToday(tenantId)
  const { rows } = await openInvoicesAsOf(tenantId, today)
  const map = new Map<string, DebtorSummary>()
  for (const r of rows) {
    const d = map.get(r.contactId) ?? { contactId: r.contactId, displayName: r.customer, totalOwed: 0, overdue: 0, lastInvoiceDate: null }
    d.totalOwed += r.balance
    if (r.daysPastDue > 0) d.overdue += r.balance
    if (!d.lastInvoiceDate || r.date > d.lastInvoiceDate) d.lastInvoiceDate = r.date
    map.set(r.contactId, d)
  }
  return [...map.values()]
    .map((d) => ({ ...d, totalOwed: roundMoney(d.totalOwed), overdue: roundMoney(d.overdue) }))
    .sort((a, b) => b.totalOwed - a.totalOwed)
    .slice(0, limit)
}
