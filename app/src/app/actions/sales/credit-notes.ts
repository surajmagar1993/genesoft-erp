"use server"

import { assertOpenPeriod, assertOpenPeriodIn } from "@/lib/period-lock"
import { roundMoney } from "@/lib/gst-engine"
import { isRecordId, isUuid } from "@/lib/utils"
import { prisma } from "@/lib/prisma"
import { nextSequence } from "@/lib/sequence"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { revalidatePath } from "next/cache"
import { CREDIT_APPLICATION_PREFIX, postToLedger } from "@/lib/ledger"
import {
    CreditNoteStatus,
    CreditNoteReason,
    StockMovementType,
    InvoiceStatus,
    Prisma,
} from "@prisma/client"
import { recordContactTransaction } from "@/lib/contact-ledger"
import { logTenantAudit } from "@/lib/tenant-audit"
import { safeAction } from "@/lib/safe-action"
import { creditNoteAsInvoiceView } from "@/lib/quote-view"
import { emailSalesDocument } from "@/lib/document-email"
import { reportCaught } from "@/lib/error-reporting"
import { getTenantTaxContext } from "@/lib/tenant-tax"
import { postInvoiceStock } from "@/lib/stock"
import { returnSoldSerials, undoSerialReturn } from "@/lib/serial-stock"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "sales" as const

export interface CreditNoteItemRecord {
    id: string
    creditNoteId: string
    productId: string | null
    productName: string | null
    description: string
    hsnSacCode: string | null
    quantity: number
    unitPrice: number
    taxRate: number
    taxAmount: number
    total: number
    restockInventory: boolean
    warehouseId: string | null
    warehouseName: string | null
}

export interface CreditNoteRefundRecord {
    id: string
    creditNoteId: string
    creditNoteNumber: string
    amount: number
    refundDate: Date
    paymentMethod: string
    reference: string | null
    notes: string | null
    createdAt: Date
}

export interface CreditNoteRecord {
    id: string
    tenantId: string
    creditNoteNumber: string
    contactId: string
    contactName: string
    contactEmail: string | null
    contactPhone: string | null
    invoiceId: string | null
    invoiceNumber: string | null
    issueDate: Date
    status: CreditNoteStatus
    reason: CreditNoteReason
    subtotal: number
    taxAmount: number
    total: number
    allocatedAmount: number
    remainingBalance: number
    currencyCode: string
    notes: string | null
    terms: string | null
    items: CreditNoteItemRecord[]
    itemsCount: number
    refundsCount: number
    createdAt: Date
    updatedAt: Date
}

export interface CreateCreditNoteInput {
    contactId: string
    invoiceId?: string
    issueDate?: string
    reason: CreditNoteReason
    notes?: string
    terms?: string
    items: Array<{
        productId?: string
        description: string
        hsnSacCode?: string
        quantity: number
        unitPrice: number
        taxRate?: number
        restockInventory?: boolean
        warehouseId?: string
    }>
}

export interface ApplyCreditToInvoiceInput {
    creditNoteId: string
    invoiceId: string
    amount: number
}

export interface RecordCreditNoteRefundInput {
    creditNoteId: string
    amount: number
    refundDate?: string
    paymentMethod?: string
    reference?: string
    notes?: string
}

/** A credit note as the list shows it */
export interface CreditNoteListRow {
    id: string
    creditNoteNumber: string
    contactName: string
    invoiceNumber: string | null
    issueDate: string
    status: CreditNoteStatus
    reason: CreditNoteReason
    total: number
    remainingBalance: number
    currencyCode: string
}

export type CreditNoteListFilters = { statuses?: CreditNoteStatus[]; open?: boolean; search?: string }

/** The tenant's credit notes, newest first (list beside the open note) */
export async function getCreditNotes(page = 1, limit = 20, filters: CreditNoteListFilters = {}): Promise<{ data: CreditNoteListRow[]; total: number }> {
    try {
        const tenantId = await getTenantId(MODULE)
        const search = filters.search?.trim()
        const where: Prisma.CreditNoteWhereInput = {
            tenantId,
            ...(filters.open ? { status: CreditNoteStatus.ISSUED, remainingBalance: { gt: 0 } } : filters.statuses?.length ? { status: { in: filters.statuses } } : {}),
            ...(search ? { OR: [{ creditNoteNumber: { contains: search, mode: "insensitive" } }, { contact: { displayName: { contains: search, mode: "insensitive" } } }, { invoice: { invoiceNumber: { contains: search, mode: "insensitive" } } }] } : {}),
        }
        const [rows, total] = await Promise.all([
            prisma.creditNote.findMany({
                where,
                include: { contact: { select: { displayName: true } }, invoice: { select: { invoiceNumber: true } } },
                orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma.creditNote.count({ where }),
        ])
        return {
            data: rows.map((cn) => ({
                id: cn.id,
                creditNoteNumber: cn.creditNoteNumber,
                contactName: cn.contact.displayName,
                invoiceNumber: cn.invoice?.invoiceNumber ?? null,
                issueDate: cn.issueDate.toISOString(),
                status: cn.status,
                reason: cn.reason,
                total: Number(cn.total),
                remainingBalance: Number(cn.remainingBalance),
                currencyCode: cn.currencyCode,
            })),
            total,
        }
    } catch (err) {
        // Shown as an empty list: make sure the fault reaches System Logs
        await reportCaught(err, "load credit notes")
        return { data: [], total: 0 }
    }
}

/** One credit note with its lines, refunds, where it was used, and the customer's invoices it can still settle */
export interface CreditNoteDetail extends CreditNoteRecord {
    refunds: CreditNoteRefundRecord[]
    applications: { id: string; invoiceId: string | null; invoiceNumber: string | null; amount: number; date: Date }[]
    openInvoices: { id: string; invoiceNumber: string; balanceDue: number; currencyCode: string }[]
}

export async function getCreditNote(id: string): Promise<CreditNoteDetail | null> {
    if (!isUuid(id)) return null
    const tenantId = await getTenantId(MODULE)
    const cn = await prisma.creditNote.findFirst({
        where: { id, tenantId },
        include: {
            contact: { select: { displayName: true, email: true, phone: true } },
            invoice: { select: { invoiceNumber: true } },
            items: { include: { product: { select: { name: true } }, warehouse: { select: { name: true, code: true } } } },
            refunds: { orderBy: { refundDate: "desc" } },
        },
    })
    if (!cn) return null
    const [applications, invoices] = await Promise.all([
        // Applying credit records a payment on the invoice with this reference (applyCreditToInvoice)
        prisma.payment.findMany({
            where: { tenantId, contactId: cn.contactId, reference: `${CREDIT_APPLICATION_PREFIX}${cn.creditNoteNumber}` },
            select: { id: true, amount: true, paymentDate: true, invoice: { select: { id: true, invoiceNumber: true } } },
            orderBy: { paymentDate: "desc" },
        }),
        prisma.invoice.findMany({
            where: { tenantId, contactId: cn.contactId, type: { not: "PROFORMA" }, status: { in: [InvoiceStatus.SENT, InvoiceStatus.VIEWED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE] } },
            select: { id: true, invoiceNumber: true, total: true, currencyCode: true, payments: { where: { tenantId }, select: { amount: true } } },
            orderBy: { invoiceDate: "asc" },
            take: 100,
        }),
    ])
    return {
        id: cn.id,
        tenantId: cn.tenantId,
        creditNoteNumber: cn.creditNoteNumber,
        contactId: cn.contactId,
        contactName: cn.contact.displayName,
        contactEmail: cn.contact.email,
        contactPhone: cn.contact.phone,
        invoiceId: cn.invoiceId,
        invoiceNumber: cn.invoice?.invoiceNumber || null,
        issueDate: cn.issueDate,
        status: cn.status,
        reason: cn.reason,
        subtotal: Number(cn.subtotal),
        taxAmount: Number(cn.taxAmount),
        total: Number(cn.total),
        allocatedAmount: Number(cn.allocatedAmount),
        remainingBalance: Number(cn.remainingBalance),
        currencyCode: cn.currencyCode,
        notes: cn.notes,
        terms: cn.terms,
        itemsCount: cn.items.length,
        refundsCount: cn.refunds.length,
        items: cn.items.map((i) => ({
            id: i.id,
            creditNoteId: i.creditNoteId,
            productId: i.productId,
            productName: i.product?.name || null,
            description: i.description,
            hsnSacCode: i.hsnSacCode,
            quantity: Number(i.quantity),
            unitPrice: Number(i.unitPrice),
            taxRate: Number(i.taxRate),
            taxAmount: Number(i.taxAmount),
            total: Number(i.total),
            restockInventory: i.restockInventory,
            warehouseId: i.warehouseId,
            warehouseName: i.warehouse ? `${i.warehouse.name} (${i.warehouse.code})` : null,
        })),
        createdAt: cn.createdAt,
        updatedAt: cn.updatedAt,
        refunds: cn.refunds.map((r) => ({
            id: r.id,
            creditNoteId: r.creditNoteId,
            creditNoteNumber: cn.creditNoteNumber,
            amount: Number(r.amount),
            refundDate: r.refundDate,
            paymentMethod: r.paymentMethod,
            reference: r.reference,
            notes: r.notes,
            createdAt: r.createdAt,
        })),
        applications: applications.map((a) => ({ id: a.id, invoiceId: a.invoice?.id ?? null, invoiceNumber: a.invoice?.invoiceNumber ?? null, amount: Number(a.amount), date: a.paymentDate })),
        openInvoices: invoices
            .map((i) => ({ id: i.id, invoiceNumber: i.invoiceNumber, currencyCode: i.currencyCode, balanceDue: roundMoney(Number(i.total) - i.payments.reduce((s, p) => s + Number(p.amount), 0)) }))
            .filter((i) => i.balanceDue > 0),
    }
}

/** Choices for the New credit note page: customers, their invoices, warehouses (restock) and products */
export async function getCreditNoteFormLookups() {
    const tenantId = await getTenantId(MODULE)
    const [customers, invoices, warehouses, products] = await Promise.all([
        prisma.contact.findMany({ where: { tenantId, isActive: true }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" }, take: 1000 }),
        prisma.invoice.findMany({
            where: { tenantId, type: { not: "PROFORMA" }, status: { notIn: [InvoiceStatus.CANCELLED, InvoiceStatus.DRAFT] } },
            select: { id: true, invoiceNumber: true, contactId: true, total: true, currencyCode: true },
            orderBy: { invoiceDate: "desc" },
            take: 2000,
        }),
        prisma.warehouse.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
        prisma.product.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true, sku: true, unitPrice: true, hsnSacCode: true }, orderBy: { name: "asc" }, take: 1000 }),
    ])
    return {
        customers: customers.map((c) => ({ id: c.id, name: c.displayName })),
        invoices: invoices.map((i) => ({ id: i.id, invoiceNumber: i.invoiceNumber, contactId: i.contactId, total: Number(i.total), currencyCode: i.currencyCode })),
        warehouses,
        products: products.map((p) => ({ id: p.id, name: p.name, sku: p.sku, unitPrice: Number(p.unitPrice), hsnSacCode: p.hsnSacCode })),
    }
}
export type CreditNoteFormLookups = Awaited<ReturnType<typeof getCreditNoteFormLookups>>

/** A customer or invoice named in the New credit note link that isn't in the lookup lists (they hold the first 1,000 / newest 2,000) */
export async function getCreditNotePreset(customerId?: string, invoiceId?: string) {
    const tenantId = await getTenantId(MODULE)
    const invoice = invoiceId && isRecordId(invoiceId)
        ? await prisma.invoice.findFirst({ where: { id: invoiceId, tenantId, type: { not: "PROFORMA" }, status: { notIn: [InvoiceStatus.CANCELLED, InvoiceStatus.DRAFT] } }, select: { id: true, invoiceNumber: true, contactId: true, total: true, currencyCode: true } })
        : null
    const contactId = invoice?.contactId ?? (customerId && isUuid(customerId) ? customerId : undefined)
    const customer = contactId ? await prisma.contact.findFirst({ where: { id: contactId, tenantId }, select: { id: true, displayName: true } }) : null
    return {
        customer: customer ? { id: customer.id, name: customer.displayName } : null,
        invoice: invoice ? { id: invoice.id, invoiceNumber: invoice.invoiceNumber, contactId: invoice.contactId, total: Number(invoice.total), currencyCode: invoice.currencyCode } : null,
    }
}

/**
 * Issue a new Credit Note.
 */
async function _createCreditNote(input: CreateCreditNoteInput) {
    const tenantId = await getTenantManagerId(MODULE)
    if (!input.contactId) throw new Error("Customer contact is required")
    if (!Object.values(CreditNoteReason).includes(input.reason)) throw new Error("Choose a reason for the credit note")
    if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("At least one line item is required")
    await assertTenantRefs(tenantId, { contact: input.contactId, invoice: input.invoiceId, product: input.items.map((i) => i.productId), warehouse: input.items.map((i) => i.warehouseId) })
    await assertOpenPeriod(tenantId, input.issueDate || new Date())
    for (const [i, item] of input.items.entries()) {
        if (typeof item.quantity !== "number" || !Number.isFinite(item.quantity) || item.quantity <= 0) throw new Error(`Line ${i + 1}: enter a quantity above zero`)
        if (typeof item.unitPrice !== "number" || !Number.isFinite(item.unitPrice) || item.unitPrice < 0) throw new Error(`Line ${i + 1}: enter a price of zero or more`)
        const rate = item.taxRate ?? 0
        if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > 100) throw new Error(`Line ${i + 1}: tax must be between 0 and 100%`)
        if (!String(item.description || "").trim()) throw new Error(`Line ${i + 1}: enter a description`)
    }

    // The note is in the invoice's currency, or the business's own when it isn't tied to an invoice
    const sourceInvoice = input.invoiceId
        ? await prisma.invoice.findFirst({
              where: { id: input.invoiceId, tenantId },
              select: { contactId: true, total: true, currencyCode: true, type: true, invoiceNumber: true, creditNotes: { where: { status: { not: CreditNoteStatus.VOID } }, select: { total: true } } },
          })
        : null
    if (sourceInvoice && sourceInvoice.contactId !== input.contactId) throw new Error("This invoice belongs to a different customer")
    if (sourceInvoice?.type === "PROFORMA") throw new Error("A credit note can't be issued against a proforma invoice")
    const currencyCode = sourceInvoice?.currencyCode || (await getTenantTaxContext(tenantId)).currency

    // Sequential credit note number
    const currentYear = new Date().getFullYear()
    const creditNoteNumber = await nextSequence(prisma, "creditNote", tenantId, `CN-${currentYear}-`, 4)

    let subtotal = 0
    let taxAmount = 0

    const itemsToCreate = input.items.map(item => {
        const qty = item.quantity
        const price = item.unitPrice
        const itemSubtotal = roundMoney(qty * price)
        const rate = item.taxRate ?? 0
        const itemTax = roundMoney(itemSubtotal * (rate / 100))
        const itemTotal = itemSubtotal + itemTax

        subtotal += itemSubtotal
        taxAmount += itemTax

        return {
            productId: item.productId || null,
            description: item.description.trim(),
            hsnSacCode: item.hsnSacCode?.trim() || null,
            quantity: qty,
            unitPrice: price,
            taxRate: rate,
            taxAmount: itemTax,
            total: itemTotal,
            restockInventory: Boolean(item.restockInventory && item.productId && item.warehouseId),
            warehouseId: item.warehouseId || null,
        }
    })

    subtotal = roundMoney(subtotal)
    taxAmount = roundMoney(taxAmount)
    const total = roundMoney(subtotal + taxAmount)
    if (!(total > 0)) throw new Error("The credit note total must be more than zero")
    if (sourceInvoice) {
        // All credit against one invoice can't come to more than the invoice itself
        const alreadyCredited = sourceInvoice.creditNotes.reduce((sum: number, cn: { total: unknown }) => sum + Number(cn.total), 0)
        const room = Math.round((Number(sourceInvoice.total) - alreadyCredited) * 100) / 100
        if (total > room + 0.005) {
            throw new Error(`Invoice ${sourceInvoice.invoiceNumber} has ${currencyCode} ${Math.max(0, room).toFixed(2)} left that can be credited; this note is ${currencyCode} ${total.toFixed(2)}.`)
        }
    }

    const newCreditNote = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // 1. Create CreditNote
        const cn = await tx.creditNote.create({
            data: {
                tenantId,
                creditNoteNumber,
                contactId: input.contactId,
                invoiceId: input.invoiceId || null,
                issueDate: input.issueDate ? new Date(input.issueDate) : new Date(),
                status: CreditNoteStatus.ISSUED,
                reason: input.reason,
                currencyCode,
                subtotal,
                taxAmount,
                total,
                allocatedAmount: 0,
                remainingBalance: total,
                notes: input.notes?.trim() || null,
                terms: input.terms?.trim() || null,
                items: {
                    create: itemsToCreate.map(item => ({
                        tenantId,
                        productId: item.productId,
                        description: item.description,
                        hsnSacCode: item.hsnSacCode,
                        quantity: item.quantity,
                        unitPrice: item.unitPrice,
                        taxRate: item.taxRate,
                        taxAmount: item.taxAmount,
                        total: item.total,
                        restockInventory: item.restockInventory,
                        warehouseId: item.warehouseId,
                    }))
                }
            }
        })

        // 2. If restockInventory, atomically increment stock and record movement
        const serialItems = new Set((await tx.product.findMany({ where: { tenantId, tracksSerials: true, id: { in: itemsToCreate.flatMap((i) => (i.restockInventory && i.productId ? [i.productId] : [])) } }, select: { id: true } })).map((p) => p.id))
        for (const item of itemsToCreate) {
            if (item.restockInventory && item.productId && item.warehouseId && serialItems.has(item.productId)) {
                // Serial items: the units sold on the invoice come back by serial
                await returnSoldSerials(tx, { tenantId, productId: item.productId, invoiceNumber: sourceInvoice?.invoiceNumber ?? null, creditNoteNumber: cn.creditNoteNumber, quantity: Number(item.quantity), warehouseId: item.warehouseId })
            } else if (item.restockInventory && item.productId && item.warehouseId) {
                // Upsert warehouse stock
                const existingStock = await tx.warehouseStock.findFirst({
                    where: {
                        tenantId,
                        warehouseId: item.warehouseId,
                        productId: item.productId,
                    }
                })

                if (existingStock) {
                    await tx.warehouseStock.update({
                        where: { id: existingStock.id },
                        data: {
                            quantity: { increment: item.quantity }
                        }
                    })
                } else {
                    await tx.warehouseStock.create({
                        data: {
                            tenantId,
                            warehouseId: item.warehouseId,
                            productId: item.productId,
                            quantity: item.quantity,
                        }
                    })
                }

                // Increment aggregate product stock
                await tx.product.update({
                    where: { id: item.productId, tenantId },
                    data: {
                        stockQty: { increment: item.quantity }
                    }
                })

                // Record stock movement
                await tx.stockMovement.create({
                    data: {
                        tenantId,
                        warehouseId: item.warehouseId,
                        productId: item.productId,
                        type: StockMovementType.RETURN,
                        quantity: item.quantity,
                        previousQty: existingStock ? Number(existingStock.quantity) : 0,
                        newQty: (existingStock ? Number(existingStock.quantity) : 0) + Number(item.quantity),
                        referenceNo: cn.creditNoteNumber,
                        reason: `Customer return via Credit Note #${cn.creditNoteNumber}`,
                    }
                })
            }
        }

        return cn
    })

    // Record ledger entry (CREDIT under customer reducing AR)
    try {
        await recordContactTransaction(tenantId, {
            contactId: input.contactId,
            type: "CREDIT_NOTE",
            amount: -Math.abs(total), // the customer owes less
            currencyCode,
            referenceId: newCreditNote.id,
            description: `Credit Note #${newCreditNote.creditNoteNumber}`,
            date: newCreditNote.issueDate,
        })
    } catch (err) {
        await reportCaught(err, "createCreditNote: customer balance entry", { tenantId, creditNoteId: newCreditNote.id })
    }

    await postToLedger(tenantId, { kind: "creditNote", id: newCreditNote.id })

    revalidatePath("/sales/credit-notes")
    revalidatePath("/finance/receivable")
    return { id: newCreditNote.id, creditNoteNumber: newCreditNote.creditNoteNumber }
}

/**
 * Apply available credit note balance to an open or partially-paid invoice.
 */
async function _applyCreditToInvoice(input: ApplyCreditToInvoiceInput) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertOpenPeriod(tenantId, new Date()) // the application is booked today
    if (!tenantId) throw new Error("Unauthorized tenant context")

    const { creditNoteId, invoiceId } = input
    const amount = Math.round(Number(input.amount) * 100) / 100
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Amount to apply must be greater than zero")

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // Lock both documents, so two saves at the same moment can't use the same credit twice
        const noteRows: { id: string }[] = await tx.$queryRaw`select id from credit_notes where id = ${creditNoteId}::uuid and tenant_id = ${tenantId}::uuid for update`
        if (noteRows.length === 0) throw new Error("Credit note not found")
        const creditNote = await tx.creditNote.findFirstOrThrow({ where: { id: creditNoteId, tenantId } })
        if (creditNote.status === CreditNoteStatus.VOID) throw new Error("This credit note has been voided")

        const invoiceRows: { id: string }[] = await tx.$queryRaw`select id from invoices where id = ${invoiceId} and tenant_id = ${tenantId}::uuid for update`
        if (invoiceRows.length === 0) throw new Error("Invoice not found")
        const invoice = await tx.invoice.findFirstOrThrow({ where: { id: invoiceId, tenantId } })
        if (invoice.contactId !== creditNote.contactId) throw new Error("This credit note belongs to a different customer")
        if (invoice.type === "PROFORMA") throw new Error("Credit can't be applied to a proforma invoice")
        if (invoice.status === InvoiceStatus.DRAFT || invoice.status === InvoiceStatus.CANCELLED) throw new Error(`Credit can't be applied to a ${invoice.status.toLowerCase()} invoice`)
        if (invoice.currencyCode !== creditNote.currencyCode) throw new Error(`This credit note is in ${creditNote.currencyCode} and the invoice is in ${invoice.currencyCode}`)

        const remaining = Math.round(Number(creditNote.remainingBalance) * 100)
        const cents = Math.round(amount * 100)
        if (cents > remaining) throw new Error(`Amount cannot exceed the available credit balance (${creditNote.currencyCode} ${(remaining / 100).toFixed(2)})`)

        const paidBefore = await tx.payment.aggregate({ where: { invoiceId, tenantId }, _sum: { amount: true } })
        const dueCents = Math.round(Number(invoice.total) * 100) - Math.round(Number(paidBefore._sum.amount || 0) * 100)
        if (cents > dueCents) throw new Error(`Invoice ${invoice.invoiceNumber} has ${invoice.currencyCode} ${(Math.max(0, dueCents) / 100).toFixed(2)} left to pay; you can't apply more than that`)

        await tx.creditNote.update({
            where: { id: creditNoteId, tenantId },
            data: {
                allocatedAmount: { increment: amount },
                remainingBalance: { decrement: amount },
                status: cents === remaining ? CreditNoteStatus.APPLIED : CreditNoteStatus.ISSUED,
            }
        })

        // Settles the invoice from the customer's credit: no money moves, so no ledger journal (see CREDIT_APPLICATION_PREFIX)
        await tx.payment.create({
            data: {
                tenantId,
                invoiceId,
                contactId: invoice.contactId,
                amount,
                type: "INBOUND",
                paymentDate: new Date(),
                paymentMethod: "OTHER",
                currencyCode: invoice.currencyCode,
                reference: `${CREDIT_APPLICATION_PREFIX}${creditNote.creditNoteNumber}`,
                notes: `Applied Credit Note #${creditNote.creditNoteNumber}`,
            }
        })

        await tx.invoice.update({
            where: { id: invoiceId, tenantId },
            data: { status: cents === dueCents ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID }
        })
    })

    // A status change can mean goods now leave stock (an invoice paid in full), same as a payment
    await postInvoiceStock(tenantId, { invoiceId })
    await logTenantAudit(tenantId, "CREDIT_NOTE_APPLIED", { target: { type: "CREDIT_NOTE", id: creditNoteId }, metadata: { invoiceId, amount } })

    revalidatePath("/sales/credit-notes")
    revalidatePath("/sales/invoices")
    return { success: true }
}

/**
 * Record a direct cash or bank refund disbursement for a credit note.
 */
async function _recordCreditNoteRefund(input: RecordCreditNoteRefundInput) {
    const tenantId = await getTenantManagerId(MODULE)

    const { creditNoteId, refundDate, paymentMethod = "BANK_TRANSFER", reference, notes } = input
    const amount = Math.round(Number(input.amount) * 100) / 100
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Refund amount must be greater than zero")
    if (refundDate && Number.isNaN(new Date(refundDate).getTime())) throw new Error("The refund date isn't a valid date")
    await assertOpenPeriod(tenantId, refundDate || new Date())

    const { refund, creditNote } = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // Lock the note, so two saves at the same moment can't refund the same credit twice
        const rows: { id: string }[] = await tx.$queryRaw`select id from credit_notes where id = ${creditNoteId}::uuid and tenant_id = ${tenantId}::uuid for update`
        if (rows.length === 0) throw new Error("Credit note not found")
        const creditNote = await tx.creditNote.findFirstOrThrow({ where: { id: creditNoteId, tenantId } })
        if (creditNote.status === CreditNoteStatus.VOID) throw new Error("This credit note has been voided")
        const remaining = Math.round(Number(creditNote.remainingBalance) * 100)
        const cents = Math.round(amount * 100)
        if (cents > remaining) throw new Error(`Refund amount cannot exceed the open credit balance (${creditNote.currencyCode} ${(remaining / 100).toFixed(2)})`)
        const newStatus = cents === remaining ? CreditNoteStatus.REFUNDED : CreditNoteStatus.ISSUED

        // 1. Create refund record
        const r = await tx.creditNoteRefund.create({
            data: {
                tenantId,
                creditNoteId,
                amount,
                refundDate: refundDate ? new Date(refundDate) : new Date(),
                paymentMethod,
                reference: reference?.trim() || null,
                notes: notes?.trim() || null,
            }
        })

        // 2. Update credit note balances
        await tx.creditNote.update({
            where: { id: creditNoteId, tenantId },
            data: {
                allocatedAmount: { increment: amount },
                remainingBalance: { decrement: amount },
                status: newStatus,
            }
        })

        return { refund: r, creditNote }
    })

    // Record ledger REFUND entry
    try {
        await recordContactTransaction(tenantId, {
            contactId: creditNote.contactId,
            type: "REFUND",
            amount,
            currencyCode: creditNote.currencyCode,
            referenceId: creditNote.id,
            description: `Refund payout for Credit Note #${creditNote.creditNoteNumber} via ${paymentMethod}`,
            date: refund.refundDate,
        })
    } catch (err) {
        await reportCaught(err, "recordCreditNoteRefund: customer balance entry", { tenantId, creditNoteId })
    }

    await postToLedger(tenantId, { kind: "creditNoteRefund", id: refund.id })
    await logTenantAudit(tenantId, "CREDIT_NOTE_REFUNDED", { target: { type: "CREDIT_NOTE", id: creditNoteId }, metadata: { creditNoteNumber: creditNote.creditNoteNumber, amount, paymentMethod } })

    revalidatePath("/sales/credit-notes")
    return { id: refund.id }
}

/**
 * Void an unapplied credit note.
 */
async function _voidCreditNote(creditNoteId: string) {
    const tenantId = await getTenantManagerId(MODULE)

    const creditNote = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const rows: { id: string }[] = await tx.$queryRaw`select id from credit_notes where id = ${creditNoteId}::uuid and tenant_id = ${tenantId}::uuid for update`
        if (rows.length === 0) throw new Error("Credit note not found")
        const note = await tx.creditNote.findFirstOrThrow({ where: { id: creditNoteId, tenantId }, include: { refunds: true, items: true, invoice: { select: { invoiceNumber: true } } } })
        if (note.status === CreditNoteStatus.VOID) throw new Error("This credit note is already voided")
        await assertOpenPeriodIn(tx, tenantId, note.issueDate)
        if (Number(note.allocatedAmount) > 0 || note.refunds.length > 0) {
            throw new Error("Cannot void a credit note that has already been partially allocated or refunded")
        }

        await tx.creditNote.update({
            where: { id: creditNoteId, tenantId },
            data: { status: CreditNoteStatus.VOID, remainingBalance: 0 },
        })

        // Goods the note put back into stock leave it again
        for (const item of note.items) {
            if (!item.restockInventory || !item.productId || !item.warehouseId) continue
            const qty = Number(item.quantity)
            if (note.invoice && (await tx.product.count({ where: { id: item.productId, tenantId, tracksSerials: true } }))) {
                await undoSerialReturn(tx, { tenantId, productId: item.productId, invoiceNumber: note.invoice.invoiceNumber, creditNoteNumber: note.creditNoteNumber, quantity: qty })
                continue
            }
            const stock = await tx.warehouseStock.findFirst({ where: { tenantId, warehouseId: item.warehouseId, productId: item.productId } })
            const before = Number(stock?.quantity ?? 0)
            if (stock) await tx.warehouseStock.update({ where: { id: stock.id }, data: { quantity: { decrement: qty } } })
            await tx.product.update({ where: { id: item.productId, tenantId }, data: { stockQty: { decrement: qty } } })
            await tx.stockMovement.create({
                data: {
                    tenantId,
                    warehouseId: item.warehouseId,
                    productId: item.productId,
                    type: StockMovementType.ADJUSTMENT,
                    quantity: -qty,
                    previousQty: before,
                    newQty: before - qty,
                    referenceNo: note.creditNoteNumber,
                    reason: `Credit Note #${note.creditNoteNumber} voided: return reversed`,
                },
            })
        }
        return note
    })

    await postToLedger(tenantId, { kind: "creditNote", id: creditNoteId })
    // Undo the credit on the customer's statement
    try {
        await recordContactTransaction(tenantId, {
            contactId: creditNote.contactId,
            type: "CREDIT_NOTE",
            amount: Math.abs(Number(creditNote.total)),
            currencyCode: creditNote.currencyCode,
            referenceId: creditNote.id,
            description: `Credit Note #${creditNote.creditNoteNumber} voided`,
            date: new Date(),
        })
    } catch (err) {
        await reportCaught(err, "voidCreditNote: customer balance entry", { tenantId, creditNoteId })
    }

    revalidatePath("/sales/credit-notes")
    await logTenantAudit(tenantId, "CREDIT_NOTE_VOIDED", { target: { type: "CREDIT_NOTE", id: creditNoteId }, metadata: { creditNoteNumber: creditNote.creditNoteNumber } })
    return { success: true }
}

/* Exported as ActionResult (safeAction): the screen shows the real message; the client calls unwrap() */
export async function applyCreditToInvoice(...args: Parameters<typeof _applyCreditToInvoice>) {
    return safeAction(() => _applyCreditToInvoice(...args))
}
export async function createCreditNote(...args: Parameters<typeof _createCreditNote>) {
    return safeAction(() => _createCreditNote(...args))
}
export async function recordCreditNoteRefund(...args: Parameters<typeof _recordCreditNoteRefund>) {
    return safeAction(() => _recordCreditNoteRefund(...args))
}
export async function voidCreditNote(...args: Parameters<typeof _voidCreditNote>) {
    return safeAction(() => _voidCreditNote(...args))
}

async function _sendCreditNoteEmail(id: string) {
    const tenantId = await getTenantManagerId(MODULE)
    const note = isUuid(id) ? await creditNoteAsInvoiceView(tenantId, id) : null
    if (!note) throw new Error("Credit note not found")
    // The view keeps the credit note's own status (ISSUED, APPLIED, VOID…)
    if (String(note.status) === "VOID") throw new Error("A void credit note can't be emailed")
    const { to } = await emailSalesDocument(note, {
        label: "Credit Note",
        intro: "Please find our credit note attached to this email.",
        extraRows: note.reference ? [["For invoice", note.reference]] : [],
    })
    return { to }
}
/** Emails the credit note PDF to the customer (managers, like issuing one) */
export async function sendCreditNoteEmail(...args: Parameters<typeof _sendCreditNoteEmail>) {
    return safeAction(() => _sendCreditNoteEmail(...args))
}
