import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { assertOpenPeriod } from "@/lib/period-lock"
import { recordContactTransaction } from "@/lib/contact-ledger"
import { DEPOSIT_APPLICATION_PREFIX, DEPOSIT_REFUND_PREFIX, syncLedgerIn } from "@/lib/ledger"
import { isDay } from "@/lib/rental-period"

/**
 * Rental security deposits (RENTAL_INVOICES_PLAN.md Step 6). Money received goes to "Security deposits held"
 * (a liability, never income); it leaves as a refund (payment out, `DEP-REFUND:<id>`) or is kept against one of the
 * customer's invoices (a no-cash payment on it, `DEP-APPLY:<id>`, deposits held → receivable). `kept` and `refunded`
 * are running totals of those payments; deleting one gives the amount back (`releaseCreditUses`).
 * Callers check the user, module and plan.
 */

type Tx = Prisma.TransactionClient
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "CREDIT_CARD", "DEBIT_CARD", "UPI", "CHEQUE", "OTHER"] as const
export type DepositPaymentMethod = (typeof PAYMENT_METHODS)[number]

const cents = (v: unknown) => Math.round(Number(v) * 100)
const day = (d: string) => new Date(`${d}T00:00:00Z`)
const money = (c: number) => (c / 100).toFixed(2)

function checkAmount(amount: number): number {
    const c = Math.round(Number(amount) * 100)
    if (!Number.isFinite(c) || c <= 0) throw new Error("Enter an amount greater than zero")
    if (c > 100_000_000_00) throw new Error("That amount is too large")
    return c
}
function checkMethod(m: string): DepositPaymentMethod {
    const found = PAYMENT_METHODS.find((x) => x === m)
    if (!found) throw new Error("Choose how the money was paid")
    return found
}

/** Locks the deposit row and returns it with what is still held */
async function lockedDeposit(tx: Tx, tenantId: string, depositId: string) {
    const rows: { id: string }[] = await tx.$queryRaw`select id from rental_deposits where id::text = ${depositId} and tenant_id = ${tenantId}::uuid for update`
    if (!rows.length) throw new Error("Deposit not found")
    const d = await tx.rentalDeposit.findFirstOrThrow({
        where: { id: rows[0].id, tenantId },
        select: { id: true, contactId: true, currencyCode: true, amount: true, kept: true, refunded: true, invoice: { select: { invoiceNumber: true, exchangeRate: true } } },
    })
    return { ...d, heldCents: cents(d.amount) - cents(d.kept) - cents(d.refunded) }
}

async function settleIfEmpty(tx: Tx, tenantId: string, depositId: string, heldAfter: number, on: Date) {
    if (heldAfter === 0) await tx.rentalDeposit.updateMany({ where: { id: depositId, tenantId }, data: { status: "SETTLED", settledOn: on } })
}

/** Money received as a deposit for an issued rental invoice, in that invoice's currency */
export async function collectRentalDeposit(tenantId: string, input: { invoiceId: string; amount: number; receivedOn: string; paymentMethod: string; reference?: string; notes?: string }) {
    const c = checkAmount(input.amount)
    const method = checkMethod(input.paymentMethod)
    if (!isDay(input.receivedOn)) throw new Error("Choose the date the deposit was received")
    await assertOpenPeriod(tenantId, day(input.receivedOn))
    return prisma.$transaction(async (tx: Tx) => {
        const inv = await tx.invoice.findFirst({ where: { id: input.invoiceId, tenantId }, select: { id: true, kind: true, status: true, contactId: true, currencyCode: true, invoiceNumber: true } })
        if (!inv || inv.kind !== "RENTAL") throw new Error("Rental invoice not found")
        if (inv.status === "DRAFT" || inv.status === "CANCELLED") throw new Error("Issue the rental invoice before taking its deposit")
        if (!inv.contactId) throw new Error("This rental invoice has no customer")
        const d = await tx.rentalDeposit.create({
            data: {
                tenantId, contactId: inv.contactId, invoiceId: inv.id, amount: c / 100, currencyCode: inv.currencyCode,
                receivedOn: day(input.receivedOn), paymentMethod: method,
                reference: input.reference?.trim().slice(0, 200) || null, notes: input.notes?.trim().slice(0, 1000) || null,
            },
            select: { id: true },
        })
        await syncLedgerIn(tx, tenantId, { kind: "rentalDeposit", id: d.id })
        return { id: d.id, invoiceNumber: inv.invoiceNumber }
    })
}

/** Keeps part of a deposit against one of the same customer's issued invoices (charges or unpaid rent), dated `on` */
export async function keepRentalDeposit(tenantId: string, input: { depositId: string; invoiceId: string; amount: number; on: string }) {
    const c = checkAmount(input.amount)
    if (!isDay(input.on)) throw new Error("Choose the date")
    await assertOpenPeriod(tenantId, day(input.on))
    return prisma.$transaction(async (tx: Tx) => {
        const d = await lockedDeposit(tx, tenantId, input.depositId)
        if (c > d.heldCents) throw new Error(`Only ${d.currencyCode} ${money(d.heldCents)} of this deposit is still held`)
        const rows: { id: string }[] = await tx.$queryRaw`select id from invoices where id = ${input.invoiceId} and tenant_id = ${tenantId}::uuid for update`
        if (!rows.length) throw new Error("Invoice not found")
        const inv = await tx.invoice.findFirstOrThrow({ where: { id: input.invoiceId, tenantId }, select: { id: true, contactId: true, currencyCode: true, status: true, type: true, total: true, invoiceNumber: true } })
        if (inv.contactId !== d.contactId) throw new Error("That invoice belongs to another customer")
        if (inv.type === "PROFORMA" || ["DRAFT", "CANCELLED"].includes(inv.status)) throw new Error(`${inv.invoiceNumber} isn't an issued invoice`)
        if (inv.currencyCode !== d.currencyCode) throw new Error(`The deposit is in ${d.currencyCode} and ${inv.invoiceNumber} is in ${inv.currencyCode}`)
        const paid = await tx.payment.aggregate({ where: { invoiceId: inv.id, tenantId }, _sum: { amount: true } })
        const due = cents(inv.total) - cents(paid._sum.amount ?? 0)
        if (c > due) throw new Error(`${inv.invoiceNumber} has ${inv.currencyCode} ${money(Math.max(0, due))} left to pay`)
        const p = await tx.payment.create({
            data: {
                tenantId, invoiceId: inv.id, contactId: d.contactId, amount: c / 100, type: "INBOUND", paymentDate: day(input.on), paymentMethod: "OTHER",
                currencyCode: d.currencyCode, exchangeRate: d.invoice?.exchangeRate ?? null,
                reference: `${DEPOSIT_APPLICATION_PREFIX}${d.id}`, notes: `Deposit kept${d.invoice ? ` from ${d.invoice.invoiceNumber}` : ""}`,
            },
            select: { id: true },
        })
        await tx.rentalDeposit.updateMany({ where: { id: d.id, tenantId }, data: { kept: { increment: c / 100 } } })
        await settleIfEmpty(tx, tenantId, d.id, d.heldCents - c, day(input.on))
        await tx.invoice.updateMany({ where: { id: inv.id, tenantId }, data: { status: c === due ? "PAID" : "PARTIALLY_PAID" } })
        await recordContactTransaction(tenantId, { contactId: d.contactId, type: "PAYMENT", amount: -c / 100, currencyCode: d.currencyCode, referenceId: p.id, description: `Deposit kept against ${inv.invoiceNumber}`, date: day(input.on) }, tx)
        await syncLedgerIn(tx, tenantId, { kind: "payment", id: p.id })
        return { paymentId: p.id, invoiceNumber: inv.invoiceNumber }
    }, { maxWait: 15_000 })
}

/** Pays part or all of what is still held back to the customer */
export async function refundRentalDeposit(tenantId: string, input: { depositId: string; amount: number; on: string; paymentMethod: string; reference?: string }) {
    const c = checkAmount(input.amount)
    const method = checkMethod(input.paymentMethod)
    if (!isDay(input.on)) throw new Error("Choose the refund date")
    await assertOpenPeriod(tenantId, day(input.on))
    return prisma.$transaction(async (tx: Tx) => {
        const d = await lockedDeposit(tx, tenantId, input.depositId)
        if (c > d.heldCents) throw new Error(`Only ${d.currencyCode} ${money(d.heldCents)} of this deposit is still held`)
        const p = await tx.payment.create({
            data: {
                tenantId, contactId: d.contactId, amount: c / 100, type: "OUTBOUND", paymentDate: day(input.on), paymentMethod: method,
                currencyCode: d.currencyCode, exchangeRate: d.invoice?.exchangeRate ?? null,
                reference: `${DEPOSIT_REFUND_PREFIX}${d.id}`,
                notes: [`Deposit refunded${d.invoice ? ` for ${d.invoice.invoiceNumber}` : ""}`, input.reference?.trim().slice(0, 200)].filter(Boolean).join(". "),
            },
            select: { id: true },
        })
        await tx.rentalDeposit.updateMany({ where: { id: d.id, tenantId }, data: { refunded: { increment: c / 100 } } })
        await settleIfEmpty(tx, tenantId, d.id, d.heldCents - c, day(input.on))
        await syncLedgerIn(tx, tenantId, { kind: "payment", id: p.id })
        return { paymentId: p.id }
    })
}

/** Removes a deposit entered by mistake: only while none of it was kept or refunded */
export async function deleteRentalDeposit(tenantId: string, depositId: string) {
    const row = await prisma.rentalDeposit.findFirst({ where: { id: depositId, tenantId }, select: { receivedOn: true } })
    if (!row) throw new Error("Deposit not found")
    await assertOpenPeriod(tenantId, row.receivedOn)
    return prisma.$transaction(async (tx: Tx) => {
        const d = await lockedDeposit(tx, tenantId, depositId)
        if (cents(d.kept) || cents(d.refunded)) throw new Error("Part of this deposit was already kept or refunded: delete those payments first")
        await tx.rentalDeposit.deleteMany({ where: { id: d.id, tenantId } })
        await syncLedgerIn(tx, tenantId, { kind: "rentalDeposit", id: d.id })
    })
}

export interface DepositView {
    id: string
    receivedOn: string
    amount: number
    kept: number
    refunded: number
    held: number
    currencyCode: string
    paymentMethod: string | null
    reference: string | null
    settled: boolean
    uses: { id: string; kind: "kept" | "refunded"; amount: number; on: string; invoiceNumber: string | null }[]
}

/** A rental invoice's deposits, with where each part went, and the customer's invoices a deposit can still be kept against */
export async function depositsForInvoice(tenantId: string, invoiceId: string) {
    const inv = await prisma.invoice.findFirst({ where: { id: invoiceId, tenantId }, select: { contactId: true, currencyCode: true } })
    if (!inv?.contactId) return { deposits: [] as DepositView[], openInvoices: [] as { id: string; invoiceNumber: string; due: number }[] }
    const rows = await prisma.rentalDeposit.findMany({ where: { tenantId, invoiceId }, orderBy: { receivedOn: "asc" } })
    const refs = rows.flatMap((r) => [`${DEPOSIT_APPLICATION_PREFIX}${r.id}`, `${DEPOSIT_REFUND_PREFIX}${r.id}`])
    const [uses, open] = await Promise.all([
        refs.length ? prisma.payment.findMany({ where: { tenantId, reference: { in: refs } }, select: { id: true, reference: true, amount: true, paymentDate: true, invoice: { select: { invoiceNumber: true } } }, orderBy: { paymentDate: "asc" } }) : [],
        prisma.invoice.findMany({
            where: { tenantId, contactId: inv.contactId, currencyCode: inv.currencyCode, type: { not: "PROFORMA" }, status: { in: ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"] } },
            select: { id: true, invoiceNumber: true, total: true, payments: { select: { amount: true } } },
            orderBy: { invoiceDate: "asc" },
            take: 50,
        }),
    ])
    const deposits: DepositView[] = rows.map((r) => ({
        id: r.id,
        receivedOn: r.receivedOn.toISOString().slice(0, 10),
        amount: Number(r.amount),
        kept: Number(r.kept),
        refunded: Number(r.refunded),
        held: (cents(r.amount) - cents(r.kept) - cents(r.refunded)) / 100,
        currencyCode: r.currencyCode,
        paymentMethod: r.paymentMethod,
        reference: r.reference,
        settled: r.status === "SETTLED",
        uses: uses
            .filter((u) => u.reference?.endsWith(r.id))
            .map((u) => ({ id: u.id, kind: u.reference!.startsWith(DEPOSIT_APPLICATION_PREFIX) ? "kept" as const : "refunded" as const, amount: Number(u.amount), on: u.paymentDate.toISOString().slice(0, 10), invoiceNumber: u.invoice?.invoiceNumber ?? null })),
    }))
    const openInvoices = open
        .map((o) => ({ id: o.id, invoiceNumber: o.invoiceNumber, due: (cents(o.total) - o.payments.reduce((s, p) => s + cents(p.amount), 0)) / 100 }))
        .filter((o) => o.due > 0)
    return { deposits, openInvoices }
}
