"use server"

import { revalidatePath } from "next/cache"
import type { RecurringFrequency } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { businessToday } from "@/lib/attendance"
import { roundMoney } from "@/lib/gst-engine"
import { isUuid } from "@/lib/utils"
import { FREQUENCIES, billLineTotals, type RecurringBillLine } from "@/lib/recurring-purchases"

/** Recurring bills and expenses: Finance EDIT sets them up and pauses them; deleting a schedule is Finance FULL */
const MODULE = "finance" as const

const realDay = (v: unknown) => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
    const d = new Date(`${v}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null
}
const ymd = (d: Date) => d.toISOString().slice(0, 10)

export interface RecurringPurchaseRow {
    id: string
    kind: "BILL" | "EXPENSE"
    name: string
    vendor: string | null
    frequency: RecurringFrequency
    frequencyLabel: string
    nextRunDate: string
    endDate: string | null
    status: string
    amount: number
    currency: string
    drafts: { date: string; kind: string; id: string }[]
}

export interface RecurringPurchaseInput {
    kind: "BILL" | "EXPENSE"
    name: string
    frequency: RecurringFrequency
    firstRunDate: string
    endDate?: string | null
    contactId?: string | null
    // bills
    lines?: RecurringBillLine[]
    dueDays?: number
    // expenses
    title?: string
    category?: string
    accountId?: string
    paymentAccountId?: string | null
    amount?: number
    taxAmount?: number
    notes?: string
}

async function _listRecurringPurchases(): Promise<RecurringPurchaseRow[]> {
    const tenantId = await getTenantId(MODULE)
    const rows = await prisma.recurringPurchase.findMany({
        where: { tenantId },
        orderBy: [{ status: "asc" }, { nextRunDate: "asc" }],
        include: { runs: { orderBy: { runDate: "desc" }, take: 3, select: { runDate: true, docKind: true, docId: true } } },
    })
    const contactIds = [...new Set(rows.map((r) => r.contactId).filter((x): x is string => !!x))]
    const contacts = new Map((await prisma.contact.findMany({ where: { tenantId, id: { in: contactIds } }, select: { id: true, displayName: true } })).map((c) => [c.id, c.displayName]))
    return rows.map((r) => ({
        id: r.id, kind: r.kind as "BILL" | "EXPENSE", name: r.name, vendor: r.contactId ? contacts.get(r.contactId) ?? null : null, frequency: r.frequency, frequencyLabel: FREQUENCIES[r.frequency],
        nextRunDate: ymd(r.nextRunDate), endDate: r.endDate ? ymd(r.endDate) : null, status: r.status, currency: r.currencyCode,
        amount: r.kind === "BILL" ? billLineTotals((Array.isArray(r.lines) ? r.lines : []) as unknown as RecurringBillLine[]).total : roundMoney(Number(r.amount ?? 0) + Number(r.taxAmount ?? 0)),
        drafts: r.runs.map((x) => ({ date: ymd(x.runDate), kind: x.docKind, id: x.docId })),
    }))
}

/** The schedule's fields checked against this business (vendor, accounts, items) and the rules for its kind */
async function clean(tenantId: string, input: RecurringPurchaseInput, today: string, currentNext: string | null) {
    if (input.kind !== "BILL" && input.kind !== "EXPENSE") throw new Error("Choose a bill or an expense")
    const name = String(input.name ?? "").trim().slice(0, 120)
    if (!name) throw new Error("Give the schedule a name")
    if (!Object.hasOwn(FREQUENCIES, input.frequency)) throw new Error("Choose how often it repeats")
    const first = realDay(input.firstRunDate)
    if (!first) throw new Error("Choose the day of the first draft")
    // Never in the past (that would make back-dated drafts), except keeping a schedule's own next day as it is
    if (first < today && first !== currentNext) throw new Error(currentNext ? "The next draft can't be in the past" : "The first draft can't be in the past")
    const end = input.endDate ? realDay(input.endDate) : null
    if (input.endDate && !end) throw new Error("Choose a valid end day")
    if (end && end < first) throw new Error("The end day can't be before the first draft")
    const contactId = input.contactId || null
    await assertTenantRefs(tenantId, { contact: contactId ?? undefined })
    const base = (await prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }))?.currencyCode ?? ""
    const common = { kind: input.kind, name, frequency: input.frequency, nextRunDate: new Date(`${first}T00:00:00Z`), endDate: end ? new Date(`${end}T00:00:00Z`) : null, contactId, currencyCode: base }
    if (input.kind === "BILL") {
        if (!contactId) throw new Error("Choose the vendor the bill comes from")
        const lines = (Array.isArray(input.lines) ? input.lines : []).slice(0, 50).map((l, i) => {
            const description = String(l.description ?? "").trim().slice(0, 500)
            const quantity = Number(l.quantity)
            const unitPrice = Number(l.unitPrice)
            const taxPercent = Number(l.taxPercent ?? 0)
            if (!description) throw new Error(`Line ${i + 1}: enter a description`)
            if (!(quantity > 0)) throw new Error(`Line ${i + 1}: enter a quantity above zero`)
            if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error(`Line ${i + 1}: enter a price of zero or more`)
            if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) throw new Error(`Line ${i + 1}: tax must be between 0 and 100%`)
            return { description, quantity, unitPrice, taxPercent, productId: l.productId || null }
        })
        if (!lines.length) throw new Error("Add at least one line")
        await assertTenantRefs(tenantId, { product: lines.map((l) => l.productId ?? undefined) })
        if (billLineTotals(lines).total <= 0) throw new Error("The bill must be more than zero")
        const dueDays = Math.round(Number(input.dueDays ?? 0))
        if (!Number.isFinite(dueDays) || dueDays < 0 || dueDays > 365) throw new Error("Days until due must be 0 to 365")
        return { ...common, lines: lines as never, dueDays, title: null, category: null, accountId: null, paymentAccountId: null, amount: null, taxAmount: null, notes: null }
    }
    const title = String(input.title ?? "").trim().slice(0, 200)
    const category = String(input.category ?? "").trim().slice(0, 80)
    const amount = roundMoney(Number(input.amount))
    const taxAmount = roundMoney(Number(input.taxAmount ?? 0))
    if (!title) throw new Error("Enter the expense title")
    if (!category) throw new Error("Choose the expense category")
    if (!(amount > 0)) throw new Error("Enter an amount above zero")
    if (!Number.isFinite(taxAmount) || taxAmount < 0) throw new Error("Tax can't be negative")
    const ids = [input.accountId, input.paymentAccountId].filter((x): x is string => !!x)
    if (!input.accountId) throw new Error("Choose the expense account")
    if ((await prisma.account.count({ where: { tenantId, id: { in: ids } } })) !== ids.length) throw new Error("Account not found")
    return { ...common, lines: [] as never, dueDays: 0, title, category, accountId: input.accountId, paymentAccountId: input.paymentAccountId || null, amount, taxAmount, notes: String(input.notes ?? "").trim().slice(0, 1000) || null }
}

async function _saveRecurringPurchase(id: string | null, input: RecurringPurchaseInput): Promise<{ id: string }> {
    const tenantId = await getTenantWriterId(MODULE)
    const { today } = await businessToday(tenantId)
    const current = id && isUuid(id) ? await prisma.recurringPurchase.findFirst({ where: { id, tenantId }, select: { kind: true, status: true, nextRunDate: true } }) : null
    if (id && !current) throw new Error("Schedule not found")
    const data = await clean(tenantId, input, today, current ? ymd(current.nextRunDate) : null)
    if (id && current) {
        if (current.kind !== data.kind) throw new Error("A bill schedule can't become an expense schedule (or the other way)")
        if (current.status === "STOPPED") throw new Error("This schedule has stopped. Set up a new one.")
        const { count } = await prisma.recurringPurchase.updateMany({ where: { id, tenantId }, data })
        if (!count) throw new Error("Schedule not found")
        await logTenantAudit(tenantId, "RECURRING_PURCHASE_SAVED", { target: { type: "recurring_purchase", id }, metadata: { name: data.name } })
        revalidatePath("/finance/recurring")
        return { id }
    }
    const user = await getCurrentUser()
    const row = await prisma.recurringPurchase.create({ data: { tenantId, ...data, createdBy: user?.id ?? null }, select: { id: true } })
    await logTenantAudit(tenantId, "RECURRING_PURCHASE_SAVED", { target: { type: "recurring_purchase", id: row.id }, metadata: { name: data.name, created: true } })
    revalidatePath("/finance/recurring")
    return row
}

/** Pause, resume (a paused one restarts from its next day, never in the past) or stop for good */
async function _setRecurringPurchaseStatus(id: string, status: "ACTIVE" | "PAUSED" | "STOPPED"): Promise<{ done: true }> {
    const tenantId = await getTenantWriterId(MODULE)
    if (!["ACTIVE", "PAUSED", "STOPPED"].includes(status)) throw new Error("Unknown status")
    const s = isUuid(id) ? await prisma.recurringPurchase.findFirst({ where: { id, tenantId } }) : null
    if (!s) throw new Error("Schedule not found")
    if (s.status === "STOPPED") throw new Error("This schedule has stopped")
    const { today } = await businessToday(tenantId)
    // Resuming: drafts for days missed while paused are not made (the next one is today at the earliest)
    const next = status === "ACTIVE" && ymd(s.nextRunDate) < today ? { nextRunDate: new Date(`${today}T00:00:00Z`) } : {}
    const { count } = await prisma.recurringPurchase.updateMany({ where: { id, tenantId }, data: { status, ...next } })
    if (!count) throw new Error("Schedule not found")
    await logTenantAudit(tenantId, "RECURRING_PURCHASE_STATUS", { target: { type: "recurring_purchase", id }, metadata: { name: s.name, status } })
    revalidatePath("/finance/recurring")
    return { done: true }
}

/** Deletes the schedule; drafts already made stay as they are */
async function _deleteRecurringPurchase(id: string): Promise<{ done: true }> {
    const tenantId = await getTenantManagerId(MODULE)
    const s = isUuid(id) ? await prisma.recurringPurchase.findFirst({ where: { id, tenantId }, select: { name: true } }) : null
    if (!s) throw new Error("Schedule not found")
    const { count } = await prisma.recurringPurchase.deleteMany({ where: { id, tenantId } })
    if (!count) throw new Error("Schedule not found")
    await logTenantAudit(tenantId, "RECURRING_PURCHASE_DELETED", { target: { type: "recurring_purchase", id }, metadata: { name: s.name } })
    revalidatePath("/finance/recurring")
    return { done: true }
}

export interface RecurringPurchaseLookups { vendors: { id: string; name: string }[]; expenseAccounts: { id: string; name: string }[]; paymentAccounts: { id: string; name: string }[]; today: string; currency: string }

async function _recurringPurchaseLookups(): Promise<RecurringPurchaseLookups> {
    const tenantId = await getTenantWriterId(MODULE)
    const [vendors, accounts, { today }, tenant] = await Promise.all([
        prisma.contact.findMany({ where: { tenantId, isActive: true }, orderBy: { displayName: "asc" }, take: 1000, select: { id: true, displayName: true } }),
        prisma.account.findMany({ where: { tenantId, isActive: true, type: { in: ["EXPENSE", "ASSET"] } }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, type: true } }),
        businessToday(tenantId),
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
    ])
    const label = (a: { code: string; name: string }) => `${a.code} ${a.name}`
    return {
        vendors: vendors.map((v) => ({ id: v.id, name: v.displayName })),
        expenseAccounts: accounts.filter((a) => a.type === "EXPENSE").map((a) => ({ id: a.id, name: label(a) })),
        paymentAccounts: accounts.filter((a) => a.type === "ASSET").map((a) => ({ id: a.id, name: label(a) })),
        today,
        currency: tenant?.currencyCode ?? "",
    }
}

export async function listRecurringPurchases(...a: Parameters<typeof _listRecurringPurchases>) { return safeAction(() => _listRecurringPurchases(...a)) }
export async function saveRecurringPurchase(...a: Parameters<typeof _saveRecurringPurchase>) { return safeAction(() => _saveRecurringPurchase(...a)) }
export async function setRecurringPurchaseStatus(...a: Parameters<typeof _setRecurringPurchaseStatus>) { return safeAction(() => _setRecurringPurchaseStatus(...a)) }
export async function deleteRecurringPurchase(...a: Parameters<typeof _deleteRecurringPurchase>) { return safeAction(() => _deleteRecurringPurchase(...a)) }
export async function recurringPurchaseLookups(...a: Parameters<typeof _recurringPurchaseLookups>) { return safeAction(() => _recurringPurchaseLookups(...a)) }
