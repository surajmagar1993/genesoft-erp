"use server"

import { revalidatePath } from "next/cache"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { nextSequence } from "@/lib/sequence"
import { roundMoney } from "@/lib/gst-engine"
import { assertOpenPeriod, assertOpenPeriodIn } from "@/lib/period-lock"
import { VENDOR_CREDIT_APPLICATION_PREFIX, postToLedger } from "@/lib/ledger"
import { isUuid } from "@/lib/utils"
import { businessToday } from "@/lib/attendance"

/** Credits from suppliers (Phase 6 Step 2). Viewing: Finance VIEW; creating, using, refunds and void: Finance FULL (like customer credit notes) */
const MODULE = "finance" as const
// The same methods as payments (Prisma PaymentMethod)
const METHODS = ["CASH", "BANK_TRANSFER", "CREDIT_CARD", "DEBIT_CARD", "UPI", "CHEQUE", "OTHER"] as const

const realDay = (v: unknown) => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
    const d = new Date(`${v}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null
}
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const cents = (n: unknown) => Math.round(Number(n) * 100)

export interface VendorCreditLineInput { productId?: string | null; description: string; quantity: number; unitPrice: number; taxRate: number }

export interface VendorCreditListRow { id: string; number: string; vendor: string; contactId: string; date: string; total: number; remaining: number; currency: string; status: string; vendorReference: string | null }

export type VendorCreditView = "all" | "open" | "closed" | "void"

async function _getVendorCredits(page = 1, limit = 25, filters: { view?: string; search?: string } = {}): Promise<{ data: VendorCreditListRow[]; total: number }> {
    const tenantId = await getTenantId(MODULE)
    const view = (["all", "open", "closed", "void"] as const).includes(filters.view as VendorCreditView) ? filters.view : "all"
    const search = String(filters.search ?? "").trim().slice(0, 80)
    const where: Prisma.VendorCreditWhereInput = {
        tenantId,
        ...(view === "open" ? { status: "OPEN" } : view === "closed" ? { status: "CLOSED" } : view === "void" ? { status: "VOID" } : {}),
        ...(search ? { OR: [{ creditNumber: { contains: search, mode: "insensitive" } }, { vendorReference: { contains: search, mode: "insensitive" } }, { contact: { displayName: { contains: search, mode: "insensitive" } } }] } : {}),
    }
    const take = Math.min(Math.max(1, Math.floor(limit)), 100)
    const [rows, total] = await Promise.all([
        prisma.vendorCredit.findMany({ where, include: { contact: { select: { displayName: true } } }, orderBy: [{ creditDate: "desc" }, { createdAt: "desc" }], skip: (Math.max(1, Math.floor(page)) - 1) * take, take }),
        prisma.vendorCredit.count({ where }),
    ])
    return {
        total,
        data: rows.map((r) => ({
            id: r.id, number: r.creditNumber, vendor: r.contact.displayName, contactId: r.contactId, date: ymd(r.creditDate), total: Number(r.total),
            remaining: roundMoney(Number(r.total) - Number(r.usedAmount) - Number(r.refundedAmount)), currency: r.currencyCode, status: r.status, vendorReference: r.vendorReference,
        })),
    }
}

export interface VendorCreditDetail {
    id: string
    number: string
    vendorReference: string | null
    contactId: string
    vendor: string
    bill: { id: string; number: string } | null
    date: string
    status: string
    currency: string
    subtotal: number
    taxAmount: number
    total: number
    used: number
    refunded: number
    remaining: number
    notes: string | null
    items: { description: string; quantity: number; unitPrice: number; taxRate: number; taxAmount: number; total: number }[]
    applications: { id: string; billId: string | null; billNumber: string | null; amount: number; date: string }[]
    refunds: { id: string; amount: number; date: string; method: string; reference: string | null }[]
    /** The vendor's bills that still have something to pay, in the credit's currency */
    openBills: { id: string; number: string; date: string; due: number }[]
}

async function _getVendorCredit(id: string): Promise<VendorCreditDetail | null> {
    const tenantId = await getTenantId(MODULE)
    const vc = isUuid(id) ? await prisma.vendorCredit.findFirst({ where: { id, tenantId }, include: { contact: { select: { displayName: true } }, bill: { select: { id: true, billNumber: true } }, items: true, refunds: { orderBy: { refundDate: "desc" } } } }) : null
    if (!vc) return null
    const [applications, bills] = await Promise.all([
        prisma.payment.findMany({ where: { tenantId, contactId: vc.contactId, reference: `${VENDOR_CREDIT_APPLICATION_PREFIX}${vc.creditNumber}` }, select: { id: true, amount: true, paymentDate: true, bill: { select: { id: true, billNumber: true } } }, orderBy: { paymentDate: "desc" } }),
        prisma.bill.findMany({ where: { tenantId, contactId: vc.contactId, currencyCode: vc.currencyCode, status: { in: ["OPEN", "PARTIALLY_PAID"] } }, select: { id: true, billNumber: true, billDate: true, total: true, payments: { select: { amount: true } } }, orderBy: { billDate: "asc" }, take: 100 }),
    ])
    return {
        id: vc.id, number: vc.creditNumber, vendorReference: vc.vendorReference, contactId: vc.contactId, vendor: vc.contact.displayName,
        bill: vc.bill ? { id: vc.bill.id, number: vc.bill.billNumber } : null, date: ymd(vc.creditDate), status: vc.status, currency: vc.currencyCode,
        subtotal: Number(vc.subtotal), taxAmount: Number(vc.taxAmount), total: Number(vc.total), used: Number(vc.usedAmount), refunded: Number(vc.refundedAmount),
        remaining: roundMoney(Number(vc.total) - Number(vc.usedAmount) - Number(vc.refundedAmount)), notes: vc.notes,
        items: vc.items.map((i) => ({ description: i.description, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice), taxRate: Number(i.taxRate), taxAmount: Number(i.taxAmount), total: Number(i.total) })),
        applications: applications.map((a) => ({ id: a.id, billId: a.bill?.id ?? null, billNumber: a.bill?.billNumber ?? null, amount: Number(a.amount), date: ymd(a.paymentDate) })),
        refunds: vc.refunds.map((r) => ({ id: r.id, amount: Number(r.amount), date: ymd(r.refundDate), method: r.paymentMethod, reference: r.reference })),
        openBills: bills.map((b) => ({ id: b.id, number: b.billNumber, date: ymd(b.billDate), due: roundMoney(Number(b.total) - b.payments.reduce((s, p) => s + Number(p.amount), 0)) })).filter((b) => b.due > 0),
    }
}

/** Lines → server-side totals (never the browser's); tax per line rounded like bills */
function figures(lines: VendorCreditLineInput[]) {
    if (!Array.isArray(lines) || lines.length === 0) throw new Error("Add at least one line")
    if (lines.length > 100) throw new Error("Up to 100 lines")
    const items = lines.map((l, i) => {
        const description = String(l.description ?? "").trim().slice(0, 500)
        const quantity = Number(l.quantity)
        const unitPrice = Number(l.unitPrice)
        const taxRate = Number(l.taxRate ?? 0)
        if (!description) throw new Error(`Line ${i + 1}: enter a description`)
        if (!Number.isFinite(quantity) || quantity <= 0) throw new Error(`Line ${i + 1}: enter a quantity above zero`)
        if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error(`Line ${i + 1}: enter a price of zero or more`)
        if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) throw new Error(`Line ${i + 1}: tax must be between 0 and 100%`)
        const net = roundMoney(quantity * unitPrice)
        const taxAmount = roundMoney((net * taxRate) / 100)
        return { productId: l.productId || null, description, quantity, unitPrice, taxRate, taxAmount, total: roundMoney(net + taxAmount) }
    })
    const taxAmount = roundMoney(items.reduce((s, i) => s + i.taxAmount, 0))
    const total = roundMoney(items.reduce((s, i) => s + i.total, 0))
    if (total <= 0) throw new Error("The credit must be more than zero")
    return { items, subtotal: roundMoney(total - taxAmount), taxAmount, total }
}

async function _createVendorCredit(input: { contactId: string; billId?: string | null; creditDate: string; vendorReference?: string; notes?: string; items: VendorCreditLineInput[] }): Promise<{ id: string }> {
    const tenantId = await getTenantManagerId(MODULE)
    const creditDate = realDay(input.creditDate)
    if (!creditDate) throw new Error("Choose the credit date")
    await assertTenantRefs(tenantId, { contact: input.contactId, product: (input.items ?? []).map((i) => i.productId ?? undefined) })
    if (!input.contactId) throw new Error("Choose the vendor")
    await assertOpenPeriod(tenantId, creditDate)
    const fig = figures(input.items)
    const [tenant, bill, user] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
        input.billId ? prisma.bill.findFirst({ where: { id: input.billId, tenantId }, select: { id: true, contactId: true, currencyCode: true, status: true } }) : null,
        getCurrentUser(),
    ])
    if (input.billId && !bill) throw new Error("Bill not found")
    if (bill && bill.contactId !== input.contactId) throw new Error("That bill is from a different vendor")
    if (bill && (bill.status === "DRAFT" || bill.status === "VOID")) throw new Error(`A credit can't be raised against a ${bill.status.toLowerCase()} bill`)
    const created = await prisma.$transaction(async (tx) => {
        const creditNumber = await nextSequence(tx, "vendorCredit", tenantId, "VC-", 4)
        return tx.vendorCredit.create({
            data: {
                tenantId, creditNumber, contactId: input.contactId, billId: bill?.id ?? null, creditDate: new Date(`${creditDate}T00:00:00Z`),
                vendorReference: String(input.vendorReference ?? "").trim().slice(0, 80) || null, notes: String(input.notes ?? "").trim().slice(0, 2000) || null,
                currencyCode: bill?.currencyCode ?? tenant?.currencyCode ?? "", subtotal: fig.subtotal, taxAmount: fig.taxAmount, total: fig.total, createdBy: user?.id ?? null,
                items: { create: fig.items.map((i) => ({ tenantId, ...i })) },
            },
            select: { id: true, creditNumber: true },
        })
    })
    await postToLedger(tenantId, { kind: "vendorCredit", id: created.id })
    await logTenantAudit(tenantId, "VENDOR_CREDIT_CREATED", { target: { type: "vendor_credit", id: created.id }, metadata: { number: created.creditNumber, total: fig.total } })
    revalidatePath("/finance/vendor-credits")
    return { id: created.id }
}

/** Uses credit on one of the vendor's bills (today): a no-cash payment on the bill; never more than the credit left or the bill's due */
async function _applyVendorCredit(input: { vendorCreditId: string; billId: string; amount: number }): Promise<{ done: true }> {
    const tenantId = await getTenantManagerId(MODULE)
    await assertOpenPeriod(tenantId, new Date())
    const amount = roundMoney(Number(input.amount))
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter an amount above zero")
    if (!isUuid(input.vendorCreditId) || !isUuid(input.billId)) throw new Error("Vendor credit or bill not found")
    const { today } = await businessToday(tenantId)
    let billStatus = ""
    await prisma.$transaction(async (tx) => {
        // Both rows locked, so two uses at once can't spend the same credit or overpay the bill
        await tx.$queryRaw`SELECT id FROM vendor_credits WHERE id = ${input.vendorCreditId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
        await tx.$queryRaw`SELECT id FROM bills WHERE id = ${input.billId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
        const vc = await tx.vendorCredit.findFirst({ where: { id: input.vendorCreditId, tenantId } })
        const bill = await tx.bill.findFirst({ where: { id: input.billId, tenantId }, select: { id: true, billNumber: true, contactId: true, currencyCode: true, status: true, total: true } })
        if (!vc) throw new Error("Vendor credit not found")
        if (!bill) throw new Error("Bill not found")
        if (vc.status !== "OPEN") throw new Error(vc.status === "VOID" ? "This credit has been voided" : "No credit left")
        if (ymd(vc.creditDate) > today) throw new Error(`This credit is dated ${ymd(vc.creditDate)}: it can be used from that day`)
        if (bill.contactId !== vc.contactId) throw new Error("That bill is from a different vendor")
        if (bill.currencyCode !== vc.currencyCode) throw new Error(`The credit is in ${vc.currencyCode} and the bill in ${bill.currencyCode}`)
        if (bill.status !== "OPEN" && bill.status !== "PARTIALLY_PAID") throw new Error(`Credit can't be used on a ${bill.status.toLowerCase().replace("_", " ")} bill`)
        const left = cents(vc.total) - cents(vc.usedAmount) - cents(vc.refundedAmount)
        const paid = await tx.payment.aggregate({ where: { tenantId, billId: bill.id }, _sum: { amount: true } })
        const due = cents(bill.total) - cents(paid._sum.amount ?? 0)
        const c = cents(amount)
        if (c > left) throw new Error(`Only ${vc.currencyCode} ${(left / 100).toFixed(2)} of credit is left`)
        if (c > due) throw new Error(`Bill ${bill.billNumber} has ${bill.currencyCode} ${(Math.max(0, due) / 100).toFixed(2)} left to pay`)
        await tx.payment.create({
            data: { tenantId, billId: bill.id, contactId: bill.contactId, amount, type: "OUTBOUND", paymentDate: new Date(), paymentMethod: "OTHER", currencyCode: bill.currencyCode, reference: `${VENDOR_CREDIT_APPLICATION_PREFIX}${vc.creditNumber}`, notes: `Vendor credit ${vc.creditNumber}` },
        })
        await tx.vendorCredit.updateMany({ where: { id: vc.id, tenantId }, data: { usedAmount: { increment: amount }, status: c === left ? "CLOSED" : "OPEN" } })
        billStatus = c === due ? "PAID" : "PARTIALLY_PAID"
        await tx.bill.updateMany({ where: { id: bill.id, tenantId }, data: { status: billStatus as never } })
    })
    await postToLedger(tenantId, { kind: "bill", id: input.billId }) // status only; its journal is unchanged
    await logTenantAudit(tenantId, "VENDOR_CREDIT_APPLIED", { target: { type: "vendor_credit", id: input.vendorCreditId }, metadata: { billId: input.billId, amount } })
    revalidatePath("/finance/vendor-credits")
    revalidatePath(`/finance/bills/${input.billId}`)
    return { done: true }
}

/** Money the vendor paid back on the credit */
async function _recordVendorCreditRefund(input: { vendorCreditId: string; amount: number; refundDate: string; paymentMethod: string; reference?: string }): Promise<{ id: string }> {
    const tenantId = await getTenantManagerId(MODULE)
    const refundDate = realDay(input.refundDate)
    if (!refundDate) throw new Error("Choose the refund date")
    await assertOpenPeriod(tenantId, refundDate)
    const amount = roundMoney(Number(input.amount))
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter an amount above zero")
    if (!(METHODS as readonly string[]).includes(input.paymentMethod)) throw new Error("Choose how the money came back")
    if (!isUuid(input.vendorCreditId)) throw new Error("Vendor credit not found")
    const refund = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM vendor_credits WHERE id = ${input.vendorCreditId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
        const vc = await tx.vendorCredit.findFirst({ where: { id: input.vendorCreditId, tenantId } })
        if (!vc) throw new Error("Vendor credit not found")
        if (vc.status !== "OPEN") throw new Error(vc.status === "VOID" ? "This credit has been voided" : "No credit left")
        if (refundDate < ymd(vc.creditDate)) throw new Error(`The refund can't be dated before the credit (${ymd(vc.creditDate)})`)
        const left = cents(vc.total) - cents(vc.usedAmount) - cents(vc.refundedAmount)
        if (cents(amount) > left) throw new Error(`Only ${vc.currencyCode} ${(left / 100).toFixed(2)} of credit is left`)
        const r = await tx.vendorCreditRefund.create({ data: { tenantId, vendorCreditId: vc.id, amount, refundDate: new Date(`${refundDate}T00:00:00Z`), paymentMethod: input.paymentMethod, reference: String(input.reference ?? "").trim().slice(0, 120) || null }, select: { id: true } })
        await tx.vendorCredit.updateMany({ where: { id: vc.id, tenantId }, data: { refundedAmount: { increment: amount }, status: cents(amount) === left ? "CLOSED" : "OPEN" } })
        return r
    })
    await postToLedger(tenantId, { kind: "vendorCreditRefund", id: refund.id })
    await logTenantAudit(tenantId, "VENDOR_CREDIT_REFUNDED", { target: { type: "vendor_credit", id: input.vendorCreditId }, metadata: { amount } })
    revalidatePath("/finance/vendor-credits")
    return refund
}

/** Only a credit nothing was done with yet (not used, not refunded) */
async function _voidVendorCredit(id: string): Promise<{ done: true }> {
    const tenantId = await getTenantManagerId(MODULE)
    if (!isUuid(id)) throw new Error("Vendor credit not found")
    const number = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM vendor_credits WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
        const vc = await tx.vendorCredit.findFirst({ where: { id, tenantId } })
        if (!vc) throw new Error("Vendor credit not found")
        if (vc.status === "VOID") throw new Error("This credit is already voided")
        if (Number(vc.usedAmount) > 0 || Number(vc.refundedAmount) > 0) throw new Error("A credit that has been used or refunded can't be voided")
        await assertOpenPeriodIn(tx, tenantId, vc.creditDate)
        await tx.vendorCredit.updateMany({ where: { id, tenantId }, data: { status: "VOID" } })
        return vc.creditNumber
    })
    await postToLedger(tenantId, { kind: "vendorCredit", id })
    await logTenantAudit(tenantId, "VENDOR_CREDIT_VOIDED", { target: { type: "vendor_credit", id }, metadata: { number } })
    revalidatePath("/finance/vendor-credits")
    return { done: true }
}

/** For the new-credit form: active contacts as vendors, and their bills a credit can come from (?billId= preselects one) */
export interface VendorCreditLookups { vendors: { id: string; name: string }[]; bills: { id: string; number: string; contactId: string; currency: string; date: string }[]; base: string; preset: { contactId: string; billId: string } | null }

async function _getVendorCreditLookups(billId?: string): Promise<VendorCreditLookups> {
    const tenantId = await getTenantManagerId(MODULE)
    const [vendors, bills, tenant, preset] = await Promise.all([
        prisma.contact.findMany({ where: { tenantId, isActive: true }, orderBy: { displayName: "asc" }, take: 1000, select: { id: true, displayName: true } }),
        prisma.bill.findMany({ where: { tenantId, status: { in: ["OPEN", "PARTIALLY_PAID", "PAID"] } }, orderBy: { billDate: "desc" }, take: 1000, select: { id: true, billNumber: true, contactId: true, currencyCode: true, billDate: true } }),
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
        billId && isUuid(billId) ? prisma.bill.findFirst({ where: { id: billId, tenantId, status: { in: ["OPEN", "PARTIALLY_PAID", "PAID"] } }, select: { id: true, contactId: true } }) : null,
    ])
    return {
        vendors: vendors.map((v) => ({ id: v.id, name: v.displayName })),
        bills: bills.filter((b) => b.contactId).map((b) => ({ id: b.id, number: b.billNumber, contactId: b.contactId!, currency: b.currencyCode, date: ymd(b.billDate) })),
        base: tenant?.currencyCode ?? "",
        preset: preset?.contactId ? { contactId: preset.contactId, billId: preset.id } : null,
    }
}

export async function getVendorCreditLookups(...a: Parameters<typeof _getVendorCreditLookups>) { return safeAction(() => _getVendorCreditLookups(...a)) }
export async function getVendorCredits(...a: Parameters<typeof _getVendorCredits>) { return safeAction(() => _getVendorCredits(...a)) }
export async function getVendorCredit(...a: Parameters<typeof _getVendorCredit>) { return safeAction(() => _getVendorCredit(...a)) }
export async function createVendorCredit(...a: Parameters<typeof _createVendorCredit>) { return safeAction(() => _createVendorCredit(...a)) }
export async function applyVendorCredit(...a: Parameters<typeof _applyVendorCredit>) { return safeAction(() => _applyVendorCredit(...a)) }
export async function recordVendorCreditRefund(...a: Parameters<typeof _recordVendorCreditRefund>) { return safeAction(() => _recordVendorCreditRefund(...a)) }
export async function voidVendorCredit(...a: Parameters<typeof _voidVendorCredit>) { return safeAction(() => _voidVendorCredit(...a)) }
