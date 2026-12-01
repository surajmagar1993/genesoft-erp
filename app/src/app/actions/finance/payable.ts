"use server"

import { roundMoney } from "@/lib/gst-engine"
import { businessToday } from "@/lib/attendance"
import { ageingByParty, openBillsAsOf } from "@/lib/report-receivables"
import { getTenantId } from "@/lib/get-tenant-id"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "finance" as const

export interface PayableSummary {
  totalOutstanding: number
  totalOverdue: number
  /** Bills falling due in the 7 days starting today (not yet overdue) */
  dueNext7Days: number
  /** 30-day steps: Current (not due yet), 1–30, 31–60, 61–90, Over 90 days past due */
  agingBuckets: { label: string; value: number }[]
  /** The business's currency (every amount is converted to it) */
  currency: string
  /** Foreign-currency bills left out because their rate isn't known */
  unconverted: number
}

export interface CreditorSummary {
  contactId: string
  displayName: string
  totalOwed: number
  overdue: number
  lastBillDate: string | null
}

/**
 * What the business owes suppliers today (its calendar day): summary and top creditors from one read of the
 * same source as the AP ageing reports (openBillsAsOf): issued bills only, after payments, in its currency.
 */
export async function getPayablesOverview(limit = 10): Promise<{ summary: PayableSummary; creditors: CreditorSummary[] }> {
  const tenantId = await getTenantId(MODULE)
  const { today } = await businessToday(tenantId)
  const { rows, base, unconverted } = await openBillsAsOf(tenantId, today)
  const ageing = ageingByParty(rows, 30)
  const sum = (pred: (d: number) => boolean) => roundMoney(rows.filter((r) => pred(r.daysPastDue)).reduce((s, r) => s + r.balance, 0))
  const summary: PayableSummary = {
    totalOutstanding: ageing.total,
    totalOverdue: sum((d) => d > 0),
    dueNext7Days: sum((d) => d <= 0 && d > -7), // today and the next 6 days: 7 days
    agingBuckets: ageing.labels.map((label, i) => ({ label, value: ageing.totals[i] })),
    currency: base,
    unconverted,
  }
  const map = new Map<string, CreditorSummary>()
  for (const r of rows) {
    const c = map.get(r.contactId) ?? { contactId: r.contactId, displayName: r.party, totalOwed: 0, overdue: 0, lastBillDate: null }
    c.totalOwed += r.balance
    if (r.daysPastDue > 0) c.overdue += r.balance
    if (!c.lastBillDate || r.date > c.lastBillDate) c.lastBillDate = r.date
    map.set(r.contactId, c)
  }
  const creditors = [...map.values()]
    .map((c) => ({ ...c, totalOwed: roundMoney(c.totalOwed), overdue: roundMoney(c.overdue) }))
    .sort((a, b) => b.totalOwed - a.totalOwed)
    .slice(0, limit)
  return { summary, creditors }
}
