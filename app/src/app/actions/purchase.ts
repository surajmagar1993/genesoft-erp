"use server"

import { getCurrentUser } from "@/lib/current-user"

import { amountInBase, cancelApprovals, gate } from "@/lib/approvals"

import { reportCaught } from "@/lib/error-reporting"
import { getTenantDefaults } from "@/lib/tenant-defaults"
import type { Prisma } from "@prisma/client"
import { nextSequence } from "@/lib/sequence"
import { prisma } from "@/lib/prisma"
import { postToLedger } from "@/lib/ledger"
import { recordContactTransaction } from "@/lib/contact-ledger"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { planLimitError } from "@/lib/plan-limits"
import { PurchaseOrderStatus } from "@prisma/client"
import { safeAction } from "@/lib/safe-action"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "purchase" as const

export interface PurchaseOrderItemRecord {
    id: string
    purchaseOrderId: string
    productId: string | null
    productName?: string
    productSku?: string | null
    description: string
    hsnSacCode: string | null
    quantity: number
    receivedQty: number
    unitPrice: number
    taxPercent: number
    taxAmount: number
    lineTotal: number
}

export interface PurchaseOrderRecord {
    id: string
    tenantId: string
    vendorId: string
    vendorName: string
    vendorEmail: string | null
    vendorPhone: string | null
    vendorGstin: string | null
    warehouseId: string | null
    warehouseName: string | null
    billId: string | null
    billNumber: string | null
    orderNumber: string
    status: PurchaseOrderStatus
    orderDate: Date
    expectedDeliveryDate: Date | null
    subtotal: number
    taxAmount: number
    discount: number
    total: number
    currencyCode: string
    notes: string | null
    terms: string | null
    createdAt: Date
    items: PurchaseOrderItemRecord[]
}

export interface VendorItem {
    id: string
    displayName: string
    companyName: string | null
    email: string | null
    phone: string | null
    gstin: string | null
    city: string | null
    state: string | null
    countryCode: string | null
    balance: number
    totalOrdersCount: number
}

export interface PurchaseOverviewData {
    telemetry: {
        totalProcurementSpend: number
        openOrdersCount: number
        pendingReceiptsCount: number
        activeVendorsCount: number
        receivedOrdersCount: number
    }
    orders: PurchaseOrderRecord[]
    vendors: VendorItem[]
    warehouses: { id: string; name: string; code: string }[]
    products: { id: string; name: string; sku: string | null; unitPrice: number; unit: string; hsnSacCode: string | null }[]
}

export interface PurchaseOrderItemInput {
    productId?: string
    description: string
    hsnSacCode?: string
    quantity: number
    unitPrice: number
    taxPercent: number
}

export interface CreatePurchaseOrderInput {
    vendorId: string
    warehouseId?: string
    expectedDeliveryDate?: string
    notes?: string
    terms?: string
    currencyCode?: string
    items: PurchaseOrderItemInput[]
}

/**
 * Retrieves the complete purchase overview, telemetry cards, vendor directory,
 * and available reference data for PO creation.
 */
export async function getPurchaseOverview(): Promise<PurchaseOverviewData> {
    const tenantId = await getTenantId(MODULE)

    // 1. Fetch Purchase Orders with relations
    const rawOrders = await prisma.purchaseOrder.findMany({
        where: { tenantId },
        include: {
            vendor: {
                select: {
                    displayName: true,
                    companyName: true,
                    email: true,
                    phone: true,
                    gstin: true
                }
            },
            warehouse: {
                select: {
                    name: true
                }
            },
            bill: {
                select: {
                    billNumber: true
                }
            },
            items: {
                include: {
                    product: {
                        select: {
                            name: true,
                            sku: true
                        }
                    }
                }
            }
        },
        orderBy: { createdAt: "desc" }
    })

    let totalSpend = 0
    let openOrdersCount = 0
    let pendingReceiptsCount = 0
    let receivedOrdersCount = 0

    const orders: PurchaseOrderRecord[] = rawOrders.map((o) => {
        const totalNum = Number(o.total)
        if (o.status === "APPROVED" || o.status === "RECEIVED" || o.status === "PARTIALLY_RECEIVED") {
            totalSpend += totalNum
        }
        if (o.status === "DRAFT" || o.status === "SENT" || o.status === "APPROVED") {
            openOrdersCount++
        }
        if (o.status === "APPROVED" || o.status === "PARTIALLY_RECEIVED") {
            pendingReceiptsCount++
        }
        if (o.status === "RECEIVED") {
            receivedOrdersCount++
        }

        const items: PurchaseOrderItemRecord[] = o.items.map((i) => ({
            id: i.id,
            purchaseOrderId: i.purchaseOrderId,
            productId: i.productId,
            productName: i.product?.name || i.description,
            productSku: i.product?.sku || null,
            description: i.description,
            hsnSacCode: i.hsnSacCode,
            quantity: Number(i.quantity),
            receivedQty: Number(i.receivedQty),
            unitPrice: Number(i.unitPrice),
            taxPercent: Number(i.taxPercent),
            taxAmount: Number(i.taxAmount),
            lineTotal: Number(i.lineTotal)
        }))

        return {
            id: o.id,
            tenantId: o.tenantId,
            vendorId: o.vendorId,
            vendorName: o.vendor?.companyName || o.vendor?.displayName || "Unknown Supplier",
            vendorEmail: o.vendor?.email || null,
            vendorPhone: o.vendor?.phone || null,
            vendorGstin: o.vendor?.gstin || null,
            warehouseId: o.warehouseId,
            warehouseName: o.warehouse?.name || null,
            billId: o.billId,
            billNumber: o.bill?.billNumber || null,
            orderNumber: o.orderNumber,
            status: o.status,
            orderDate: o.orderDate,
            expectedDeliveryDate: o.expectedDeliveryDate,
            subtotal: Number(o.subtotal),
            taxAmount: Number(o.taxAmount),
            discount: Number(o.discount),
            total: totalNum,
            currencyCode: o.currencyCode,
            notes: o.notes,
            terms: o.terms,
            createdAt: o.createdAt,
            items
        }
    })

    // 2. Fetch Vendors (Contacts flagged as vendor or having purchase orders/bills)
    const rawVendors = await prisma.contact.findMany({
        where: {
            tenantId,
            OR: [
                { customerGroup: "vendor" },
                { purchaseOrders: { some: {} } },
                { bills: { some: {} } }
            ]
        },
        include: {
            _count: {
                select: { purchaseOrders: true }
            }
        },
        orderBy: { displayName: "asc" }
    })

    const vendors: VendorItem[] = rawVendors.map((v) => {
        const billing = ((v.billingAddress ?? {}) as Record<string, string | undefined>)
        return {
            id: v.id,
            displayName: v.displayName,
            companyName: v.companyName,
            email: v.email,
            phone: v.phone || v.mobile,
            gstin: v.gstin,
            city: billing.city || null,
            state: billing.state || null,
            countryCode: v.countryCode,
            balance: Number(v.balance),
            totalOrdersCount: v._count.purchaseOrders
        }
    })

    // 3. Reference Warehouses
    const rawWarehouses = await prisma.warehouse.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, name: true, code: true },
        orderBy: [{ isDefault: "desc" }, { name: "asc" }]
    })

    // 4. Reference Products (catalog)
    const rawProducts = await prisma.product.findMany({
        where: { tenantId, type: "PRODUCT", isActive: true },
        select: { id: true, name: true, sku: true, unitPrice: true, unit: true, hsnSacCode: true },
        orderBy: { name: "asc" }
    })

    const products = rawProducts.map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        unitPrice: Number(p.unitPrice),
        unit: p.unit || "Nos",
        hsnSacCode: p.hsnSacCode
    }))

    return {
        telemetry: {
            totalProcurementSpend: totalSpend,
            openOrdersCount,
            pendingReceiptsCount,
            activeVendorsCount: vendors.length,
            receivedOrdersCount
        },
        orders,
        vendors,
        warehouses: rawWarehouses,
        products
    }
}

/**
 * Creates a new supplier / vendor in the system.
 */
async function _createVendor(data: {
    companyName?: string
    displayName: string
    email?: string
    phone?: string
    gstin?: string
    city?: string
    state?: string
    countryCode?: string
}) {
    const tenantId = await getTenantWriterId(MODULE)

    const cleanDisplayName = data.displayName?.trim() || data.companyName?.trim()
    if (!cleanDisplayName) throw new Error("Supplier name is required")

    const limit = await planLimitError(tenantId, "contacts")
    if (limit) return { success: false as const, error: limit }

    const defaults = await getTenantDefaults(tenantId)
    const newVendor = await prisma.contact.create({
        data: {
            tenantId,
            currencyCode: defaults.currencyCode,
            displayName: cleanDisplayName,
            companyName: data.companyName?.trim() || null,
            email: data.email?.trim() || null,
            phone: data.phone?.trim() || null,
            gstin: data.gstin?.trim()?.toUpperCase() || null,
            countryCode: data.countryCode || defaults.countryCode,
            customerGroup: "vendor",
            tags: ["vendor", "supplier"],
            billingAddress: {
                city: data.city?.trim() || "",
                state: data.state?.trim() || "",
                country: data.countryCode || defaults.countryCode
            }
        }
    })

    revalidatePath("/purchase")
    return { success: true as const, vendor: newVendor }
}

/**
 * Creates a new Purchase Order with calculated totals and line items.
 */
async function _createPurchaseOrder(data: CreatePurchaseOrderInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertTenantRefs(tenantId, { contact: data.vendorId, warehouse: data.warehouseId, product: data.items.map((i) => i.productId) })

    if (!data.vendorId) throw new Error("Vendor selection is required")
    if (!data.items || data.items.length === 0) throw new Error("At least one purchase line item is required")

    // Generate consecutive PO number: PO-YYYY-XXXX
    const currentYear = new Date().getFullYear()
    const orderNumber = await nextSequence(prisma, "purchaseOrder", tenantId, `PO-${currentYear}-`, 4)

    let subtotal = 0
    let totalTax = 0

    const lineItemsData = data.items.map(item => {
        const qty = Number(item.quantity)
        const price = Number(item.unitPrice)
        const taxPct = Number(item.taxPercent || 0)

        if (qty <= 0) throw new Error("Item quantity must be greater than 0")
        if (price < 0) throw new Error("Item unit price cannot be negative")

        const lineBase = qty * price
        const lineTax = lineBase * (taxPct / 100)
        const lineTotal = lineBase + lineTax

        subtotal += lineBase
        totalTax += lineTax

        return {
            productId: item.productId || null,
            description: item.description.trim(),
            hsnSacCode: item.hsnSacCode?.trim() || null,
            quantity: qty,
            receivedQty: 0,
            unitPrice: price,
            taxPercent: taxPct,
            taxAmount: lineTax,
            lineTotal: lineTotal
        }
    })

    const grandTotal = subtotal + totalTax

    const newOrder = await prisma.purchaseOrder.create({
        data: {
            tenantId,
            vendorId: data.vendorId,
            warehouseId: data.warehouseId || null,
            orderNumber,
            status: "DRAFT",
            expectedDeliveryDate: data.expectedDeliveryDate ? new Date(data.expectedDeliveryDate) : null,
            subtotal,
            taxAmount: totalTax,
            discount: 0,
            total: grandTotal,
            currencyCode: data.currencyCode || (await getTenantDefaults(tenantId)).currencyCode,
            notes: data.notes?.trim() || null,
            terms: data.terms?.trim() || "Payment Net 30 days upon delivery",
            items: {
                create: lineItemsData
            }
        },
        include: {
            items: true
        }
    })

    revalidatePath("/purchase")
    return { success: true, order: newOrder }
}

/**
 * Updates the lifecycle status of a Purchase Order.
 */
async function _updatePurchaseOrderStatus(id: string, status: PurchaseOrderStatus) {
    const tenantId = await getTenantManagerId(MODULE)

    const existing = await prisma.purchaseOrder.findFirst({
        where: { id, tenantId }
    })
    if (!existing) throw new Error("Purchase Order not found")

    // Out of draft (sent or approved): the business's approval rule may need it approved first (the request stays open)
    if (existing.status === "DRAFT" && status !== "DRAFT" && status !== "CANCELLED") {
        const amount = await amountInBase(tenantId, Number(existing.total), existing.currencyCode, null)
        if ((await gate(prisma, { tenantId, docType: "PURCHASE_ORDER", docId: id, amount, submittedBy: (await getCurrentUser())?.id ?? null, unchanged: true })) === "WAITING") {
            throw new Error("This purchase order needs approval first. It's waiting in Approvals and is marked approved once it is.")
        }
    }
    if (status === "CANCELLED") await cancelApprovals(prisma, tenantId, "PURCHASE_ORDER", id)

    const updated = await prisma.purchaseOrder.update({
        where: { id },
        data: { status }
    })

    revalidatePath("/purchase")
    return { success: true, status: updated.status }
}

/**
 * Receives goods from an approved PO into a designated warehouse facility.
 * Atomically updates PO receivedQty, creates StockMovement (IN), and updates WarehouseStock + Product.stockQty.
 */
async function _receiveGoods(data: {
    purchaseOrderId: string
    warehouseId: string
    receivedItems: { itemId: string; quantity: number }[]
    notes?: string
}) {
    const tenantId = await getTenantWriterId(MODULE)
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const performedBy = user?.email || null

    const po = await prisma.purchaseOrder.findFirst({
        where: { id: data.purchaseOrderId, tenantId },
        select: { id: true, orderNumber: true, status: true, warehouseId: true }
    })
    if (!po) throw new Error("Purchase Order not found")
    if (po.status === "DRAFT") throw new Error("Send or approve this purchase order before receiving goods against it")
    if (po.status === "CANCELLED") throw new Error("A cancelled purchase order can't receive goods")
    if (po.status === "RECEIVED") throw new Error("This purchase order has already been received in full")

    const targetWarehouseId = data.warehouseId || po.warehouseId
    if (!targetWarehouseId) throw new Error("Receiving warehouse is required")
    // The warehouse must be this business's own
    await assertTenantRefs(tenantId, { warehouse: targetWarehouseId })
    if (!Array.isArray(data.receivedItems) || data.receivedItems.length === 0) throw new Error("Enter the quantity received for at least one line")

    // Transactional Goods Receipt Intake
    const txResult = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // Lock the order and read its lines again inside the transaction, so two receipts
        // saved at the same moment can't both count the same goods
        await tx.$queryRaw`select id from purchase_orders where id = ${po.id}::uuid and tenant_id = ${tenantId}::uuid for update`
        const items = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } })
        let allItemsFullyReceived = true
        let receivedSomething = false

        for (const itemInput of data.receivedItems) {
            const qtyReceivedNow = Number(itemInput.quantity)
            if (!Number.isFinite(qtyReceivedNow) || qtyReceivedNow < 0) throw new Error("Enter each received quantity as zero or more")
            if (qtyReceivedNow === 0) continue

            const itemRecord = items.find((i) => i.id === itemInput.itemId)
            if (!itemRecord) throw new Error("A line doesn't belong to this purchase order")

            const prevReceived = Number(itemRecord.receivedQty)
            const orderedQty = Number(itemRecord.quantity)
            const newReceived = prevReceived + qtyReceivedNow
            if (newReceived > orderedQty + 1e-9) {
                throw new Error(`"${itemRecord.description}": ${orderedQty - prevReceived} left to receive, you entered ${qtyReceivedNow}`)
            }
            receivedSomething = true

            if (newReceived < orderedQty) {
                allItemsFullyReceived = false
            }

            // 1. Update receivedQty on PurchaseOrderItem
            await tx.purchaseOrderItem.update({
                where: { id: itemRecord.id },
                data: { receivedQty: { increment: qtyReceivedNow } }
            })

            // 2. If item is mapped to a product catalog item, increment inventory
            if (itemRecord.productId) {
                // Add to the warehouse's stock (an atomic increment, read back for the movement record)
                const stock = await tx.warehouseStock.upsert({
                    where: {
                        warehouseId_productId: {
                            warehouseId: targetWarehouseId,
                            productId: itemRecord.productId
                        }
                    },
                    create: {
                        tenantId,
                        warehouseId: targetWarehouseId,
                        productId: itemRecord.productId,
                        quantity: qtyReceivedNow,
                    },
                    update: {
                        quantity: { increment: qtyReceivedNow }
                    },
                    select: { quantity: true }
                })
                const newWhQty = Number(stock.quantity)
                const prevWhQty = newWhQty - qtyReceivedNow

                // Increment Product Aggregate Stock
                await tx.product.updateMany({
                    where: { id: itemRecord.productId, tenantId },
                    data: { stockQty: { increment: qtyReceivedNow } }
                })

                // Record immutable StockMovement ledger entry
                await tx.stockMovement.create({
                    data: {
                        tenantId,
                        productId: itemRecord.productId,
                        warehouseId: targetWarehouseId,
                        type: "IN",
                        quantity: qtyReceivedNow,
                        previousQty: prevWhQty,
                        newQty: newWhQty,
                        reason: data.notes?.trim().slice(0, 500) || `Goods receipt for ${po.orderNumber}`,
                        referenceNo: po.orderNumber,
                        performedBy
                    }
                })
            }
        }
        if (!receivedSomething) throw new Error("Enter the quantity received for at least one line")

        // Determine new PO status
        const updatedItems = await tx.purchaseOrderItem.findMany({
            where: { purchaseOrderId: po.id }
        })
        const fullyComplete = updatedItems.every((i) => Number(i.receivedQty) >= Number(i.quantity))
        const hasSomeReceived = updatedItems.some((i) => Number(i.receivedQty) > 0)

        let newStatus: PurchaseOrderStatus = po.status
        if (fullyComplete) {
            newStatus = "RECEIVED"
        } else if (hasSomeReceived) {
            newStatus = "PARTIALLY_RECEIVED"
        }

        await tx.purchaseOrder.update({
            where: { id: po.id },
            data: {
                status: newStatus,
                warehouseId: targetWarehouseId
            }
        })

        return { allReceived: allItemsFullyReceived }
    })

    revalidatePath("/purchase")
    revalidatePath("/inventory")
    return { success: true, allReceived: txResult.allReceived }
}

/**
 * Converts an approved or received Purchase Order into an Accounts Payable vendor Bill.
 */
async function _convertPOToBill(data: string | {
    purchaseOrderId: string
    dueDate?: string
    billNumber?: string
}) {
    const tenantId = await getTenantWriterId(MODULE)
    const purchaseOrderId = typeof data === "string" ? data : data.purchaseOrderId
    const customDueDate = typeof data === "object" && data.dueDate ? new Date(data.dueDate) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    const customBillNumber = typeof data === "object" && data.billNumber ? data.billNumber.trim() : null

    const po = await prisma.purchaseOrder.findFirst({
        where: { id: purchaseOrderId, tenantId },
        include: { items: true, vendor: true }
    })
    if (!po) throw new Error("Purchase Order not found")
    if (po.billId) throw new Error("A vendor bill is already linked to this Purchase Order")
    // Only an order that went out (approved or sent) is billed: a draft may still be waiting for approval
    if (po.status === "DRAFT" || po.status === "CANCELLED") throw new Error(po.status === "DRAFT" ? "Approve or send the purchase order before billing it" : "A cancelled purchase order can't be billed")
    // The bill itself also follows the business's bill approval rule (it waits as a draft if needed)
    const amountForRule = await amountInBase(tenantId, Number(po.total), po.currencyCode, null)
    const submittedBy = (await getCurrentUser())?.id ?? null

    const currentYear = new Date().getFullYear()
    const billNumber = customBillNumber || `BILL-${currentYear}-${po.orderNumber.replace(/^PO-\d+-?/, "")}`

    const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // Re-check inside the transaction so a double click can't create two bills
        const fresh = await tx.purchaseOrder.findFirst({ where: { id: po.id, tenantId }, select: { billId: true } })
        if (fresh?.billId) throw new Error("A vendor bill is already linked to this Purchase Order")

        // 1. Create vendor Bill in Accounts Payable
        const bill = await tx.bill.create({
            data: {
                tenantId,
                contactId: po.vendorId,
                billNumber,
                status: "OPEN",
                billDate: new Date(),
                dueDate: customDueDate,
                subtotal: po.subtotal,
                taxAmount: po.taxAmount,
                discount: po.discount,
                total: po.total,
                currencyCode: po.currencyCode,
                notes: `Generated automatically from ${po.orderNumber}`,
                items: {
                    create: po.items.map((item) => ({
                        productId: item.productId,
                        description: item.description,
                        hsnSacCode: item.hsnSacCode,
                        quantity: item.quantity,
                        unitPrice: item.unitPrice,
                        taxPercent: item.taxPercent,
                        taxAmount: item.taxAmount,
                        lineTotal: item.lineTotal
                    }))
                }
            }
        })

        // 2. Link Bill to Purchase Order
        await tx.purchaseOrder.update({
            where: { id: po.id },
            data: { billId: bill.id }
        })

        if ((await gate(tx, { tenantId, docType: "BILL", docId: bill.id, amount: amountForRule, submittedBy })) === "WAITING") {
            return tx.bill.update({ where: { id: bill.id }, data: { status: "DRAFT" } })
        }
        return bill
    })

    await postToLedger(tenantId, { kind: "bill", id: result.id })
    // Supplier statement: same convention as createBill (we owe the supplier → negative); a bill waiting for approval isn't on it yet
    if (result.status !== "DRAFT") try {
        await recordContactTransaction(tenantId, {
            contactId: po.vendorId,
            type: "INVOICE",
            amount: -Math.abs(Number(po.total)),
            currencyCode: po.currencyCode,
            referenceId: result.id,
            description: `Bill ${result.billNumber} for purchase order ${po.orderNumber}`,
            date: result.billDate,
        })
    } catch (err) {
        await reportCaught(err, "PO bill: supplier ledger entry", { tenantId })
    }

    revalidatePath("/purchase")
    revalidatePath("/finance/bills")
    revalidatePath("/finance/payable")
    return { success: true, billId: result.id, billNumber: result.billNumber }
}

/* Exported as ActionResult (safeAction): the screen shows the real message; the client calls unwrap() */
export async function createVendor(...args: Parameters<typeof _createVendor>) {
    return safeAction(() => _createVendor(...args))
}
export async function createPurchaseOrder(...args: Parameters<typeof _createPurchaseOrder>) {
    return safeAction(() => _createPurchaseOrder(...args))
}
export async function updatePurchaseOrderStatus(...args: Parameters<typeof _updatePurchaseOrderStatus>) {
    return safeAction(() => _updatePurchaseOrderStatus(...args))
}
export async function receiveGoods(...args: Parameters<typeof _receiveGoods>) {
    return safeAction(() => _receiveGoods(...args))
}

// Return ActionResult so the screen can show the real message (Next.js hides thrown ones)
export async function convertPOToBill(...args: Parameters<typeof _convertPOToBill>) {
    return safeAction(() => _convertPOToBill(...args))
}
