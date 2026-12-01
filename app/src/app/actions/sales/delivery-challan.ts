"use server"

import { dueOnReceipt } from "@/lib/payment-terms"
import { lineNetAmount, roundMoney } from "@/lib/gst-engine"
import { reportCaught } from "@/lib/error-reporting"
import { toActionResult } from "@/lib/action-result"
import { assertWithinLimit } from "@/lib/plan-limits"
import { nextSequence } from "@/lib/sequence"
import { prisma } from "@/lib/prisma"
import { postToLedger } from "@/lib/ledger"
import { postInvoiceStock } from "@/lib/stock"
import { recordContactTransaction } from "@/lib/contact-ledger"
import { nextInvoiceNumber } from "@/lib/invoice-number"
import { buildInvoiceLines, contactPlaceOfSupply } from "@/lib/invoice-lines"
import { getTenantId, getTenantWriterId } from "@/lib/get-tenant-id"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { revalidatePath } from "next/cache"
import { safeAction } from "@/lib/safe-action"
import { cleanTaxRate, getTenantTaxContext } from "@/lib/tenant-tax"
import {
    ChallanReason,
    ChallanStatus,
    TransportMode,
    InvoiceType,
    InvoiceStatus
} from "@prisma/client"
import type { AddressJson } from "@/lib/json-types"
import type { Prisma } from "@prisma/client"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "sales" as const

export interface DeliveryChallanItemRecord {
    id: string
    challanId: string
    productId: string | null
    productName: string
    description: string | null
    hsnCode: string | null
    quantity: number
    unit: string
    unitPrice: number
    taxRate: number
    taxableAmount: number
    taxAmount: number
    totalAmount: number
}

export interface DeliveryChallanRecord {
    id: string
    challanNumber: string
    challanDate: Date
    contactId: string | null
    recipientName: string
    recipientEmail: string | null
    recipientPhone: string | null
    recipientGstin: string | null
    dispatchAddress: AddressJson
    deliveryAddress: AddressJson
    placeOfSupply: string | null
    reason: ChallanReason
    status: ChallanStatus
    transportMode: TransportMode
    transporterName: string | null
    transporterId: string | null
    vehicleNumber: string | null
    lrNumber: string | null
    lrDate: Date | null
    sourceWarehouseId: string | null
    sourceWarehouseName?: string | null
    salesOrderId: string | null
    salesOrderNumber?: string | null
    convertedInvoiceId: string | null
    convertedInvoiceNumber?: string | null
    totalQuantity: number
    taxableAmount: number
    taxAmount: number
    totalValue: number
    notes: string | null
    terms: string | null
    itemsCount: number
    items: DeliveryChallanItemRecord[]
    createdAt: Date
}

export interface DeliveryChallansOverviewData {
    /** The business itself, printed as the consignor */
    supplier: { name: string; taxId: string; taxIdLabel: string; address: string }
    stats: {
        totalChallansCount: number
        inTransitCount: number
        deliveredCount: number
        convertedCount: number
        totalDispatchedValue: number
    }
    challans: DeliveryChallanRecord[]
    contacts: {
        id: string
        displayName: string
        email: string | null
        phone: string | null
        gstin: string | null
        billingAddress: AddressJson
        shippingAddress: AddressJson
    }[]
    products: {
        id: string
        name: string
        sku: string | null
        hsnSacCode: string | null
        unit: string
        unitPrice: number
    }[]
    warehouses: {
        id: string
        name: string
        code: string
        address: string | null
        city: string | null
        state: string | null
    }[]
    salesOrders: {
        id: string
        orderNumber: string
        customerName: string
        total: number
        items: {
            productName: string
            qty: number
            unitPrice: number
            taxPercent: number
            lineTotal: number
            /** The order line's own discount as a % (a fixed one converted), so part deliveries get the same share off */
            discountPercent: number
        }[]
    }[]
}

/**
 * Fetch Delivery Challans overview, records, and related lookup options
 */
export async function getDeliveryChallansOverview(): Promise<DeliveryChallansOverviewData> {
    const tenantId = await getTenantId(MODULE)

    // The business's own details for the printed challan (never sample values)
    const [tenantRow, taxCtx] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, address: true } }),
        getTenantTaxContext(tenantId),
    ])
    const addr = (tenantRow?.address ?? null) as AddressJson
    const supplier = {
        name: tenantRow?.name ?? "",
        taxId: taxCtx.supplierTaxId,
        taxIdLabel: taxCtx.regime.taxIdLabel,
        address: addr ? [addr.line1 ?? addr.street, addr.line2, addr.city, addr.state, addr.pincode ?? addr.zip ?? addr.postalCode, addr.country].filter(Boolean).join(", ") : "",
    }

    const challansRaw = await prisma.deliveryChallan.findMany({
        where: { tenantId },
        include: {
            items: true,
            sourceWarehouse: { select: { name: true } },
            salesOrder: { select: { orderNumber: true } },
            convertedInvoice: { select: { invoiceNumber: true } }
        },
        orderBy: { challanDate: "desc" }
    })

    const contactsRaw = await prisma.contact.findMany({
        where: { tenantId },
        select: {
            id: true,
            displayName: true,
            email: true,
            phone: true,
            gstin: true,
            billingAddress: true,
            shippingAddress: true
        },
        orderBy: { displayName: "asc" }
    })

    const productsRaw = await prisma.product.findMany({
        where: { tenantId, isActive: true },
        select: {
            id: true,
            name: true,
            sku: true,
            hsnSacCode: true,
            unit: true,
            unitPrice: true
        },
        orderBy: { name: "asc" }
    })

    const warehousesRaw = await prisma.warehouse.findMany({
        where: { tenantId, isActive: true },
        select: {
            id: true,
            name: true,
            code: true,
            address: true,
            city: true,
            state: true
        },
        orderBy: { name: "asc" }
    })

    const salesOrdersRaw = await prisma.salesOrder.findMany({
        where: { tenantId },
        select: {
            id: true,
            orderNumber: true,
            customerName: true,
            total: true,
            items: {
                select: {
                    productName: true,
                    qty: true,
                    unitPrice: true,
                    taxPercent: true,
                    lineTotal: true,
                    discount: true,
                    discountType: true
                }
            }
        },
        orderBy: { orderDate: "desc" },
        take: 30
    })

    const challans: DeliveryChallanRecord[] = challansRaw.map((dc) => ({
        id: dc.id,
        challanNumber: dc.challanNumber,
        challanDate: dc.challanDate,
        contactId: dc.contactId,
        recipientName: dc.recipientName,
        recipientEmail: dc.recipientEmail,
        recipientPhone: dc.recipientPhone,
        recipientGstin: dc.recipientGstin,
        dispatchAddress: dc.dispatchAddress as AddressJson,
        deliveryAddress: dc.deliveryAddress as AddressJson,
        placeOfSupply: dc.placeOfSupply,
        reason: dc.reason,
        status: dc.status,
        transportMode: dc.transportMode,
        transporterName: dc.transporterName,
        transporterId: dc.transporterId,
        vehicleNumber: dc.vehicleNumber,
        lrNumber: dc.lrNumber,
        lrDate: dc.lrDate,
        sourceWarehouseId: dc.sourceWarehouseId,
        sourceWarehouseName: dc.sourceWarehouse?.name ?? null,
        salesOrderId: dc.salesOrderId,
        salesOrderNumber: dc.salesOrder?.orderNumber ?? null,
        convertedInvoiceId: dc.convertedInvoiceId,
        convertedInvoiceNumber: dc.convertedInvoice?.invoiceNumber ?? null,
        totalQuantity: Number(dc.totalQuantity),
        taxableAmount: Number(dc.taxableAmount),
        taxAmount: Number(dc.taxAmount),
        totalValue: Number(dc.totalValue),
        notes: dc.notes,
        terms: dc.terms,
        itemsCount: dc.items.length,
        items: dc.items.map((item) => ({
            id: item.id,
            challanId: item.challanId,
            productId: item.productId,
            productName: item.productName,
            description: item.description,
            hsnCode: item.hsnCode,
            quantity: Number(item.quantity),
            unit: item.unit,
            unitPrice: Number(item.unitPrice),
            taxRate: Number(item.taxRate),
            taxableAmount: Number(item.taxableAmount),
            taxAmount: Number(item.taxAmount),
            totalAmount: Number(item.totalAmount)
        })),
        createdAt: dc.createdAt
    }))

    // Telemetry stats
    const totalChallansCount = challans.length
    const inTransitCount = challans.filter(c => c.status === ChallanStatus.IN_TRANSIT).length
    const deliveredCount = challans.filter(c => c.status === ChallanStatus.DELIVERED).length
    const convertedCount = challans.filter(c => c.status === ChallanStatus.CONVERTED_TO_INVOICE).length
    const totalDispatchedValue = challans
        .filter(c => c.status !== ChallanStatus.CANCELLED)
        .reduce((sum, c) => sum + c.totalValue, 0)

    return {
        stats: {
            totalChallansCount,
            inTransitCount,
            deliveredCount,
            convertedCount,
            totalDispatchedValue
        },
        supplier,
        challans,
        contacts: (contactsRaw).map((c) => ({
            id: c.id,
            displayName: c.displayName,
            email: c.email,
            phone: c.phone,
            gstin: c.gstin,
            billingAddress: c.billingAddress as AddressJson,
            shippingAddress: c.shippingAddress as AddressJson
        })),
        products: (productsRaw).map((p) => ({
            id: p.id,
            name: p.name,
            sku: p.sku,
            hsnSacCode: p.hsnSacCode,
            unit: p.unit,
            unitPrice: Number(p.unitPrice)
        })),
        warehouses: (warehousesRaw).map((wh) => ({
            id: wh.id,
            name: wh.name,
            code: wh.code,
            address: wh.address,
            city: wh.city,
            state: wh.state
        })),
        salesOrders: (salesOrdersRaw).map((so) => ({
            id: so.id,
            orderNumber: so.orderNumber,
            customerName: so.customerName,
            total: Number(so.total),
            items: (so.items).map((item) => ({
                productName: item.productName,
                qty: Number(item.qty),
                unitPrice: Number(item.unitPrice),
                taxPercent: Number(item.taxPercent),
                lineTotal: Number(item.lineTotal),
                discountPercent: item.discountType === "FIXED"
                    ? (Number(item.qty) * Number(item.unitPrice) > 0 ? Math.min(100, (Number(item.discount) / (Number(item.qty) * Number(item.unitPrice))) * 100) : 0)
                    : Number(item.discount)
            }))
        }))
    }
}

/** The discount a challan line carries: gross less its saved taxable value, only when that value is set and lower */
function challanLineDiscount(gross: number, taxable: number): number {
    return taxable > 0 && taxable < gross ? roundMoney(gross - taxable) : 0
}

export interface CreateChallanItemInput {
    productId?: string
    productName: string
    description?: string
    hsnCode?: string
    quantity: number
    unit?: string
    unitPrice: number
    /** Empty = the business's default rate */
    taxRate?: number
    /** % off the line (from a sales order line's own discount) */
    discountPercent?: number
}

export interface CreateDeliveryChallanInput {
    contactId?: string
    recipientName: string
    recipientEmail?: string
    recipientPhone?: string
    recipientGstin?: string
    dispatchAddress: AddressJson
    deliveryAddress: AddressJson
    placeOfSupply?: string
    reason: ChallanReason
    transportMode: TransportMode
    transporterName?: string
    transporterId?: string
    vehicleNumber?: string
    lrNumber?: string
    lrDate?: string
    sourceWarehouseId?: string
    salesOrderId?: string
    notes?: string
    terms?: string
    items: CreateChallanItemInput[]
}

/**
 * Create a new Delivery Challan (Rule 55) with sequential DC-YYYY-XXXX numbering
 */
async function _createDeliveryChallan(input: CreateDeliveryChallanInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertTenantRefs(tenantId, { contact: input.contactId, warehouse: input.sourceWarehouseId, salesOrder: input.salesOrderId, product: input.items.map((i) => i.productId) })

    if (!input.items || input.items.length === 0) {
        throw new Error("Delivery challan must contain at least one line item.")
    }

    const currentYear = new Date().getFullYear()
    const challanNumber = await nextSequence(prisma, "deliveryChallan", tenantId, `DC-${currentYear}-`, 4)

    let totalQuantity = 0
    let taxableAmount = 0
    let taxAmount = 0
    let totalValue = 0

    // A line without a rate takes the business's own default (never an assumed 18%)
    const { regime } = await getTenantTaxContext(tenantId)
    const computedItems = input.items.map(item => {
        const qty = Math.max(item.quantity, 0)
        const price = Math.max(item.unitPrice, 0)
        const pct = Number(item.discountPercent) || 0
        if (pct < 0 || pct > 100) throw new Error(`${item.productName}: the discount must be between 0 and 100%`)
        // After the order line's own discount, if any
        const lineTaxable = lineNetAmount(qty, price, pct, "PERCENT")
        const rate = cleanTaxRate(item.taxRate ?? regime.defaultRate)
        const lineTax = Number((lineTaxable * (rate / 100)).toFixed(2))
        const lineTotal = Number((lineTaxable + lineTax).toFixed(2))

        totalQuantity += qty
        taxableAmount += lineTaxable
        taxAmount += lineTax
        totalValue += lineTotal

        return {
            productId: item.productId || null,
            productName: item.productName.trim(),
            description: item.description?.trim() || null,
            hsnCode: item.hsnCode?.trim() || null,
            quantity: qty,
            unit: item.unit || "PCS",
            unitPrice: price,
            taxRate: rate,
            taxableAmount: lineTaxable,
            taxAmount: lineTax,
            totalAmount: lineTotal
        }
    })

    const challan = await prisma.deliveryChallan.create({
        data: {
            tenantId,
            challanNumber,
            challanDate: new Date(),
            contactId: input.contactId || null,
            recipientName: input.recipientName.trim(),
            recipientEmail: input.recipientEmail?.trim() || null,
            recipientPhone: input.recipientPhone?.trim() || null,
            recipientGstin: input.recipientGstin?.trim() || null,
            dispatchAddress: (input.dispatchAddress || {}) as Prisma.InputJsonObject,
            deliveryAddress: (input.deliveryAddress || {}) as Prisma.InputJsonObject,
            placeOfSupply: input.placeOfSupply?.trim() || null,
            reason: input.reason,
            status: ChallanStatus.ISSUED,
            transportMode: input.transportMode || TransportMode.ROAD,
            transporterName: input.transporterName?.trim() || null,
            transporterId: input.transporterId?.trim() || null,
            vehicleNumber: input.vehicleNumber?.trim().toUpperCase() || null,
            lrNumber: input.lrNumber?.trim() || null,
            lrDate: input.lrDate ? new Date(input.lrDate) : null,
            sourceWarehouseId: input.sourceWarehouseId || null,
            salesOrderId: input.salesOrderId || null,
            totalQuantity,
            taxableAmount,
            taxAmount,
            totalValue,
            notes: input.notes?.trim() || null,
            terms: input.terms?.trim() || null,
            items: {
                create: computedItems
            }
        }
    })

    revalidatePath("/sales/delivery-challans")
    return { success: true, challan }
}

/**
 * Update Delivery Challan lifecycle status (ISSUED, IN_TRANSIT, DELIVERED, RETURNED, CANCELLED)
 */
export async function updateDeliveryChallanStatus(id: string, status: ChallanStatus) {
    const tenantId = await getTenantWriterId(MODULE)

    await prisma.deliveryChallan.update({
        where: { id, tenantId },
        data: { status }
    })

    revalidatePath("/sales/delivery-challans")
    return { success: true }
}

/**
 * 1-Click Convert Delivery Challan into a Tax Invoice (Invoice model)
 */
export async function convertChallanToInvoice(challanId: string) {
    return toActionResult(() => _convertChallanToInvoice(challanId))
}

async function _convertChallanToInvoice(challanId: string) {
    const tenantId = await getTenantWriterId(MODULE)

    const challan = await prisma.deliveryChallan.findUnique({
        where: { id: challanId, tenantId },
        include: { items: true, contact: true }
    })
    if (!challan) throw new Error("Delivery challan not found.")
    if (challan.convertedInvoiceId) throw new Error("This delivery challan has already been converted into an invoice.")
    if (!challan.contactId || !challan.contact) {
        throw new Error("Delivery challan must be associated with a valid customer contact to generate a Tax Invoice.")
    }

    // Tax follows the business's country; place of supply from the challan, else the customer
    const contact = challan.contact
    const placeOfSupply = challan.placeOfSupply || contactPlaceOfSupply(contact)
    const built = await buildInvoiceLines(tenantId, (challan.items as { productId: string | null; productName: string; description: string | null; hsnCode: string | null; quantity: unknown; unitPrice: unknown; taxRate: unknown; taxableAmount?: unknown }[]).map((item) => ({
        productId: item.productId,
        description: item.description?.trim() ? `${item.productName} — ${item.description}` : item.productName,
        hsnSacCode: item.hsnCode,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        taxRate: Number(item.taxRate ?? 0),
        // What the challan took off the line (its taxable value is after the order line's discount);
        // a challan saved without a taxable value (0) is billed in full, never as free
        discount: challanLineDiscount(Number(item.quantity) * Number(item.unitPrice), Number(item.taxableAmount ?? 0)),
        discountType: "FIXED" as const,
    })), placeOfSupply)
    const invoiceNumber = await nextInvoiceNumber(tenantId)

    await assertWithinLimit(tenantId, "invoicesPerMonth")

    return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // Re-check inside the transaction so two clicks can't create two invoices
        const fresh = await tx.deliveryChallan.findFirst({ where: { id: challanId, tenantId }, select: { convertedInvoiceId: true } })
        if (fresh?.convertedInvoiceId) throw new Error("This delivery challan has already been converted into an invoice.")

        // 1. Create Tax Invoice
        const invoice = await tx.invoice.create({
            data: {
                tenantId,
                contactId: contact.id,
                invoiceNumber,
                type: InvoiceType.TAX_INVOICE,
                status: InvoiceStatus.SENT,
                ...dueOnReceipt(new Date()),
                billTo: {
                    name: contact.displayName,
                    email: contact.email || "",
                    gstin: contact.gstin || null,
                    address: contact.billingAddress || null,
                },
                shipTo: (challan.deliveryAddress || contact.shippingAddress || {}) as never,
                placeOfSupply,
                subtotal: built.subtotal,
                taxAmount: built.taxAmount,
                discount: 0,
                total: built.total,
                currencyCode: built.currencyCode,
                notes: `Generated from Delivery Challan ${challan.challanNumber}. Purpose: ${challan.reason.replace(/_/g, " ")}.`,
                terms: challan.terms || null,
                items: { create: built.items }
            }
        })

        // 2. Mark Challan as CONVERTED_TO_INVOICE and link newly created invoice
        await tx.deliveryChallan.update({
            where: { id: challanId, tenantId },
            data: {
                status: ChallanStatus.CONVERTED_TO_INVOICE,
                convertedInvoiceId: invoice.id
            }
        })

        return { success: true, invoice }
    }).then(async (res) => {
        await postToLedger(tenantId, { kind: "invoice", id: res.invoice.id })
        await postInvoiceStock(tenantId, { invoiceId: res.invoice.id })
        try {
            await recordContactTransaction(tenantId, { contactId: challan.contactId!, type: "INVOICE", amount: built.total, currencyCode: built.currencyCode, referenceId: res.invoice.id, description: `Invoice ${invoiceNumber} (challan ${challan.challanNumber})`, date: res.invoice.invoiceDate })
        } catch (err) {
            await reportCaught(err, "challan invoice: customer ledger entry", { tenantId })
        }
        revalidatePath("/sales/delivery-challans")
        revalidatePath("/sales/invoices")
        return res
    })
}

/* Exported as ActionResult (safeAction): the screen shows the real message; the client calls unwrap() */
export async function createDeliveryChallan(...args: Parameters<typeof _createDeliveryChallan>) {
    return safeAction(() => _createDeliveryChallan(...args))
}
