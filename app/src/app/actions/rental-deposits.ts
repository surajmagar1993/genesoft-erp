"use server"

import { revalidatePath } from "next/cache"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { assertPlanFeature } from "@/lib/plan-limits"
import { safeAction } from "@/lib/safe-action"
import { isRecordId, isUuid } from "@/lib/utils"
import { logTenantAudit } from "@/lib/tenant-audit"
import { businessToday } from "@/lib/attendance"
import { collectRentalDeposit, deleteRentalDeposit, depositsForInvoice, keepRentalDeposit, refundRentalDeposit } from "@/lib/rental-deposits"

/** Rental security deposits (RENTAL_INVOICES_PLAN.md Step 6): writers take them, managers keep, refund or delete them. Sales module, Rentals plan part. */
const MODULE = "sales" as const

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const num = (v: unknown) => (v === "" || v === null || v === undefined ? NaN : Number(v))
function refresh() {
    revalidatePath("/sales/rental")
    revalidatePath("/sales/invoices")
    revalidatePath("/finance/payments")
}

async function _getRentalDeposits(invoiceId: string) {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!isRecordId(invoiceId)) throw new Error("Rental invoice not found")
    const { today } = await businessToday(tenantId)
    return { ...(await depositsForInvoice(tenantId, invoiceId)), today }
}
export async function getRentalDeposits(...args: Parameters<typeof _getRentalDeposits>) {
    return safeAction(() => _getRentalDeposits(...args))
}

async function _collectDeposit(raw: { invoiceId: string; amount: unknown; receivedOn: string; paymentMethod: string; reference?: string; notes?: string }) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!isRecordId(raw?.invoiceId)) throw new Error("Rental invoice not found")
    const { today } = await businessToday(tenantId)
    if (str(raw.receivedOn) > today) throw new Error("The date can't be in the future")
    const done = await collectRentalDeposit(tenantId, { invoiceId: raw.invoiceId, amount: num(raw.amount), receivedOn: str(raw.receivedOn), paymentMethod: str(raw.paymentMethod), reference: str(raw.reference), notes: str(raw.notes) })
    await logTenantAudit(tenantId, "RENTAL_DEPOSIT_RECEIVED", { target: { type: "invoice", id: raw.invoiceId }, metadata: { invoiceNumber: done.invoiceNumber, amount: num(raw.amount) } })
    refresh()
    return done
}
export async function collectDeposit(...args: Parameters<typeof _collectDeposit>) {
    return safeAction(() => _collectDeposit(...args))
}

async function _keepDeposit(raw: { depositId: string; invoiceId: string; amount: unknown }) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!isUuid(raw?.depositId)) throw new Error("Deposit not found")
    if (!isRecordId(raw.invoiceId)) throw new Error("Choose the invoice to keep it against")
    const { today } = await businessToday(tenantId)
    const done = await keepRentalDeposit(tenantId, { depositId: raw.depositId, invoiceId: raw.invoiceId, amount: num(raw.amount), on: today })
    await logTenantAudit(tenantId, "RENTAL_DEPOSIT_KEPT", { target: { type: "invoice", id: raw.invoiceId }, metadata: { depositId: raw.depositId, invoiceNumber: done.invoiceNumber, amount: num(raw.amount) } })
    refresh()
    return done
}
export async function keepDeposit(...args: Parameters<typeof _keepDeposit>) {
    return safeAction(() => _keepDeposit(...args))
}

async function _refundDeposit(raw: { depositId: string; amount: unknown; on: string; paymentMethod: string; reference?: string }) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!isUuid(raw?.depositId)) throw new Error("Deposit not found")
    const { today } = await businessToday(tenantId)
    if (str(raw.on) > today) throw new Error("The date can't be in the future")
    const done = await refundRentalDeposit(tenantId, { depositId: raw.depositId, amount: num(raw.amount), on: str(raw.on), paymentMethod: str(raw.paymentMethod), reference: str(raw.reference) })
    await logTenantAudit(tenantId, "RENTAL_DEPOSIT_REFUNDED", { target: { type: "payment", id: done.paymentId }, metadata: { depositId: raw.depositId, amount: num(raw.amount) } })
    refresh()
    return done
}
export async function refundDeposit(...args: Parameters<typeof _refundDeposit>) {
    return safeAction(() => _refundDeposit(...args))
}

async function _deleteDeposit(depositId: string) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!isUuid(depositId)) throw new Error("Deposit not found")
    await deleteRentalDeposit(tenantId, depositId)
    await logTenantAudit(tenantId, "RENTAL_DEPOSIT_DELETED", { target: { type: "rental_deposit", id: depositId } })
    refresh()
    return { done: true }
}
export async function deleteDeposit(...args: Parameters<typeof _deleteDeposit>) {
    return safeAction(() => _deleteDeposit(...args))
}
