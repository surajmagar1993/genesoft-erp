import type { Prisma, RecurringFrequency } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { nextSequence } from "@/lib/sequence"
import { roundMoney } from "@/lib/gst-engine"
import { businessToday } from "@/lib/attendance"
import { reportCaught } from "@/lib/error-reporting"
import { isLocked, lockOf } from "@/lib/period-lock"
import { postToLedger } from "@/lib/ledger"
import { gate } from "@/lib/approvals"

/**
 * Recurring bills and expenses (Phase 6 Step 3). On each run day the daily job makes a DRAFT bill or expense dated
 * that day for someone to check; nothing reaches the books until they open the bill or approve/pay the expense.
 * Days are calendar days (YYYY-MM-DD, stored at UTC midnight); missed days are caught up (up to 12 per schedule a run).
 */

export const FREQUENCIES: Record<RecurringFrequency, string> = { WEEKLY: "Every week", BIWEEKLY: "Every 2 weeks", MONTHLY: "Every month", QUARTERLY: "Every 3 months", BIANNUALLY: "Every 6 months", ANNUALLY: "Every year" }

export interface RecurringBillLine { description: string; quantity: number; unitPrice: number; taxPercent: number; productId?: string | null }

const MAX_CATCH_UP = 12

/**
 * The run day after `day`. Months keep the day of the month, or the month's last day when it's shorter
 * (31 Jan → 28 Feb). shortcut: like recurring invoices, a schedule that hit a short month stays on that day after
 * (→ 28 Mar); store the first day if month-end schedules need to go back to the 31st.
 */
export function nextRunAfter(day: string, frequency: RecurringFrequency): string {
    const [y, m, d] = day.split("-").map(Number)
    const plusDays = (n: number) => new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
    if (frequency === "WEEKLY") return plusDays(7)
    if (frequency === "BIWEEKLY") return plusDays(14)
    const months = frequency === "MONTHLY" ? 1 : frequency === "QUARTERLY" ? 3 : frequency === "BIANNUALLY" ? 6 : 12
    const want = d
    const first = new Date(Date.UTC(y, m - 1 + months, 1))
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
    return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(want, last))).toISOString().slice(0, 10)
}

/** Bill lines checked and totalled the same way as on a bill (tax per line, rounded) */
export function billLineTotals(lines: RecurringBillLine[]) {
    const items = lines.map((l) => {
        const net = roundMoney(Number(l.quantity) * Number(l.unitPrice))
        const taxAmount = roundMoney((net * Number(l.taxPercent || 0)) / 100)
        return { description: l.description, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice), taxPercent: Number(l.taxPercent || 0), taxAmount, lineTotal: roundMoney(net + taxAmount), productId: l.productId || null }
    })
    const subtotal = roundMoney(items.reduce((s, i) => s + i.lineTotal - i.taxAmount, 0))
    const taxAmount = roundMoney(items.reduce((s, i) => s + i.taxAmount, 0))
    return { items, subtotal, taxAmount, total: roundMoney(subtotal + taxAmount) }
}

const at = (day: string) => new Date(`${day}T00:00:00Z`)
const ymd = (d: Date) => d.toISOString().slice(0, 10)
type Schedule = Prisma.RecurringPurchaseGetPayload<object>

/** One draft for one run day, inside the caller's transaction; the run row (unique per day) stops a second one */
async function makeDraft(tx: Prisma.TransactionClient, s: Schedule, runDay: string): Promise<{ kind: "BILL" | "EXPENSE"; id: string }> {
    if (s.kind === "BILL") {
        const t = billLineTotals((Array.isArray(s.lines) ? s.lines : []) as unknown as RecurringBillLine[])
        // A placeholder number, replaced with the supplier's own when the real bill comes in
        const billNumber = `RB-${runDay.replaceAll("-", "")}-${s.id.slice(0, 6).toUpperCase()}`
        const bill = await tx.bill.create({
            data: {
                tenantId: s.tenantId, contactId: s.contactId, billNumber, status: "DRAFT", billDate: at(runDay), dueDate: at(new Date(Date.parse(`${runDay}T00:00:00Z`) + s.dueDays * 86_400_000).toISOString().slice(0, 10)),
                subtotal: t.subtotal, taxAmount: t.taxAmount, discount: 0, total: t.total, currencyCode: s.currencyCode, notes: `From the recurring bill "${s.name}"`,
                items: { create: t.items },
            } as never,
            select: { id: true },
        })
        await tx.recurringPurchaseRun.create({ data: { tenantId: s.tenantId, scheduleId: s.id, runDate: at(runDay), docKind: "BILL", docId: bill.id } })
        return { kind: "BILL", id: bill.id }
    }
    const amount = Number(s.amount ?? 0)
    const tax = Number(s.taxAmount ?? 0)
    const expenseNumber = await nextSequence(tx, "expense", s.tenantId, `EXP-${runDay.slice(0, 4)}-`, 4)
    const exp = await tx.expense.create({
        data: {
            tenantId: s.tenantId, expenseNumber, title: s.title ?? s.name, category: s.category ?? "Other", accountId: s.accountId!, paymentAccountId: s.paymentAccountId, vendorId: s.contactId,
            // Waiting for approval: the Expenses screen's Approve / Mark paid then puts it in the books
            amount, taxAmount: tax, totalAmount: roundMoney(amount + tax), currencyCode: s.currencyCode, expenseDate: at(runDay), status: "PENDING_APPROVAL", notes: s.notes ?? `From the recurring expense "${s.name}"`,
        },
        select: { id: true },
    })
    await tx.recurringPurchaseRun.create({ data: { tenantId: s.tenantId, scheduleId: s.id, runDate: at(runDay), docKind: "EXPENSE", docId: exp.id } })
    // In the business's currency (schedules are), so the rule's amount compares directly
    await gate(tx, { tenantId: s.tenantId, docType: "EXPENSE", docId: exp.id, amount: roundMoney(amount + tax), submittedBy: s.createdBy })
    return { kind: "EXPENSE", id: exp.id }
}

/** Something a schedule needs that is gone (deleted vendor, account or item): it is paused and its creator told */
class ScheduleBroken extends Error {}

async function assertRefs(tx: Prisma.TransactionClient, s: Schedule): Promise<void> {
    if (s.contactId && !(await tx.contact.count({ where: { id: s.contactId, tenantId: s.tenantId } }))) throw new ScheduleBroken("its vendor was deleted")
    if (s.kind === "EXPENSE") {
        const ids = [s.accountId, s.paymentAccountId].filter((x): x is string => !!x)
        if (!s.accountId || (await tx.account.count({ where: { tenantId: s.tenantId, id: { in: ids } } })) !== ids.length) throw new ScheduleBroken("one of its accounts was deleted")
    } else {
        const products = ((Array.isArray(s.lines) ? s.lines : []) as unknown as RecurringBillLine[]).map((l) => l.productId).filter((x): x is string => !!x)
        if (products.length && (await tx.product.count({ where: { tenantId: s.tenantId, id: { in: products } } })) !== new Set(products).size) throw new ScheduleBroken("an item on it was deleted")
    }
}

/**
 * Makes the drafts that are due for one schedule (up to its business's today), moves it to its next run day,
 * stops it after its end day. Run days in a locked period are skipped (nothing may be dated there). Returns the
 * drafts made, and the bill ids (for the ledger), even when a later day fails.
 */
export async function runSchedule(scheduleId: string, today: string, deadline = Infinity): Promise<{ made: number; billIds: string[]; skippedLocked: number; error?: unknown }> {
    let made = 0
    let skippedLocked = 0
    const billIds: string[] = []
    try {
        for (let i = 0; i < MAX_CATCH_UP && Date.now() < deadline; i++) {
            const done = await prisma.$transaction(async (tx) => {
                await tx.$queryRaw`SELECT id FROM recurring_purchases WHERE id = ${scheduleId}::uuid FOR UPDATE`
                const s = await tx.recurringPurchase.findUnique({ where: { id: scheduleId } })
                if (!s || s.status !== "ACTIVE") return false
                const runDay = ymd(s.nextRunDate)
                if (runDay > today) return false
                if (s.endDate && runDay > ymd(s.endDate)) {
                    await tx.recurringPurchase.update({ where: { id: s.id }, data: { status: "STOPPED" } })
                    return false
                }
                const { lock, zone } = await lockOf(tx, s.tenantId)
                const locked = isLocked(lock, runDay, zone)
                const already = await tx.recurringPurchaseRun.count({ where: { scheduleId: s.id, runDate: at(runDay) } })
                if (!already && !locked) {
                    await assertRefs(tx, s)
                    const doc = await makeDraft(tx, s, runDay)
                    if (doc.kind === "BILL") billIds.push(doc.id)
                    made++
                }
                if (locked) skippedLocked++
                const next = nextRunAfter(runDay, s.frequency)
                await tx.recurringPurchase.update({ where: { id: s.id }, data: { nextRunDate: at(next), ...(s.endDate && next > ymd(s.endDate) ? { status: "STOPPED" } : {}) } })
                return true
            })
            if (!done) break
        }
    } catch (error) {
        if (error instanceof ScheduleBroken) {
            // Paused (not retried every day); whoever set it up is told why
            const s = await prisma.recurringPurchase.update({ where: { id: scheduleId }, data: { status: "PAUSED" }, select: { tenantId: true, name: true, createdBy: true } })
            if (s.createdBy) await prisma.notification.create({ data: { type: "bill", tenantId: s.tenantId, userId: s.createdBy, isRead: false, title: `"${s.name}" is paused`, description: `No draft was made: ${error.message}. Fix the schedule and resume it.`, link: "/finance/recurring" } })
            return { made, billIds, skippedLocked }
        }
        return { made, billIds, skippedLocked, error }
    }
    return { made, billIds, skippedLocked }
}

/** Daily job: every active schedule that is due, each on its business's own today; tells whoever set it up */
export async function runDueRecurringPurchases(deadline = Infinity): Promise<{ drafts: number; failed: number }> {
    const due = await prisma.recurringPurchase.findMany({
        where: { status: "ACTIVE", nextRunDate: { lte: new Date(Date.now() + 86_400_000) } },
        select: { id: true, tenantId: true, name: true, kind: true, createdBy: true },
        take: 2000,
    })
    const todays = new Map<string, string>()
    let drafts = 0
    let failed = 0
    for (const s of due) {
        if (Date.now() >= deadline) break // the rest wait for tomorrow's run
        try {
            if (!todays.has(s.tenantId)) todays.set(s.tenantId, (await businessToday(s.tenantId)).today)
            const { made, billIds, error } = await runSchedule(s.id, todays.get(s.tenantId)!, deadline)
            for (const id of billIds) await postToLedger(s.tenantId, { kind: "bill", id }) // drafts: nothing is posted
            drafts += made
            if (error) {
                failed++
                await reportCaught(error, "recurring bill/expense", { tenantId: s.tenantId, scheduleId: s.id })
            }
            if (made && s.createdBy) {
                await prisma.notification.create({
                    data: {
                        type: "bill", tenantId: s.tenantId, userId: s.createdBy, isRead: false,
                        title: `${made} draft ${s.kind === "BILL" ? "bill" : "expense"}${made === 1 ? "" : "s"} to check`,
                        description: `From "${s.name}". Check the amount, then ${s.kind === "BILL" ? "enter the supplier's bill number and open it" : "approve or pay it"}.`,
                        link: s.kind === "BILL" ? "/finance/bills?view=draft" : "/finance/expenses",
                    },
                })
            }
        } catch (err) {
            failed++
            await reportCaught(err, "recurring bill/expense", { tenantId: s.tenantId, scheduleId: s.id })
        }
    }
    return { drafts, failed }
}
