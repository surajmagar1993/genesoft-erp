"use server"

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { assertTenantRefs as assertRefs } from "@/lib/tenant-refs"
import { revalidatePath } from "next/cache"
import { BatchStatus, StockMovementType } from "@prisma/client"
import { isBefore, addDays } from "date-fns"
import { safeAction } from "@/lib/safe-action"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "inventory" as const

export interface BatchItem {
    id: string
    productId: string
    productName: string
    productSku: string | null
    warehouseId: string
    warehouseName: string
    warehouseCode: string
    batchNumber: string
    initialQty: number
    currentQty: number
    manufacturingDate: Date | null
    expiryDate: Date | null
    status: BatchStatus
    costPrice: number | null
    supplierBatchNo: string | null
    notes: string | null
    createdAt: Date
    updatedAt: Date
    daysToExpiry: number | null
}

export interface BatchTelemetry {
    totalBatches: number
    activeBatches: number
    expiringSoonBatches: number
    expiredBatches: number
    recalledBatches: number
}

export interface BatchOverviewData {
    telemetry: BatchTelemetry
    batches: BatchItem[]
    products: {
        id: string
        name: string
        sku: string | null
        barcode: string | null
        unit: string
        stockQty: number
    }[]
    warehouses: {
        id: string
        name: string
        code: string
    }[]
}

export interface TraceabilityAuditResult {
    found: boolean
    type?: "BATCH"
    batch?: BatchItem
    product?: {
        id: string
        name: string
        sku: string | null
        barcode: string | null
        category: string | null
        stockQty: number
    } | null
    movements?: {
        id: string
        type: string
        quantity: number
        reason: string | null
        referenceNo: string | null
        warehouseName: string
        createdAt: Date
    }[]
}

/**
 * Batches with their figures, and the items and warehouses for the forms.
 */
export async function getBatchOverview(): Promise<BatchOverviewData> {
    const tenantId = await getTenantId(MODULE)
    const now = new Date()
    const thirtyDaysAhead = addDays(now, 30)

    const [rawBatches, products, warehouses] = await Promise.all([
        prisma.productBatch.findMany({
            where: { tenantId },
            include: {
                product: {
                    select: { id: true, name: true, sku: true }
                },
                warehouse: {
                    select: { id: true, name: true, code: true }
                }
            },
            orderBy: [{ expiryDate: "asc" }, { createdAt: "desc" }]
        }),
        prisma.product.findMany({
            where: { tenantId, type: "PRODUCT", isActive: true },
            select: { id: true, name: true, sku: true, customAttributes: true, unit: true, stockQty: true },
            orderBy: { name: "asc" }
        }),
        prisma.warehouse.findMany({
            where: { tenantId, isActive: true },
            select: { id: true, name: true, code: true },
            orderBy: { name: "asc" }
        })
    ])

    let activeBatches = 0
    let expiringSoonBatches = 0
    let expiredBatches = 0
    let recalledBatches = 0

    const batches: BatchItem[] = rawBatches.map((b) => {
        let daysToExpiry: number | null = null
        if (b.expiryDate) {
            const diffTime = new Date(b.expiryDate).getTime() - now.getTime()
            daysToExpiry = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
        }

        // Count telemetry
        if (b.status === "ACTIVE") {
            activeBatches++
            if (b.expiryDate && isBefore(new Date(b.expiryDate), thirtyDaysAhead) && Number(b.currentQty) > 0) {
                expiringSoonBatches++
            }
        }
        if (b.status === "EXPIRED" || (b.expiryDate && isBefore(new Date(b.expiryDate), now) && Number(b.currentQty) > 0)) {
            expiredBatches++
        }
        if (b.status === "RECALLED") {
            recalledBatches++
        }

        return {
            id: b.id,
            productId: b.productId,
            productName: b.product.name,
            productSku: b.product.sku,
            warehouseId: b.warehouseId,
            warehouseName: b.warehouse.name,
            warehouseCode: b.warehouse.code,
            batchNumber: b.batchNumber,
            initialQty: Number(b.initialQty),
            currentQty: Number(b.currentQty),
            manufacturingDate: b.manufacturingDate,
            expiryDate: b.expiryDate,
            status: b.status,
            costPrice: b.costPrice ? Number(b.costPrice) : null,
            supplierBatchNo: b.supplierBatchNo,
            notes: b.notes,
            createdAt: b.createdAt,
            updatedAt: b.updatedAt,
            daysToExpiry
        }
    })

    return {
        telemetry: {
            totalBatches: batches.length,
            activeBatches,
            expiringSoonBatches,
            expiredBatches,
            recalledBatches
        },
        batches,
        products: products.map((p) => ({
            id: p.id,
            name: p.name,
            sku: p.sku,
            barcode: (p.customAttributes as { barcode?: string | null } | null)?.barcode || p.sku || null,
            unit: p.unit,
            stockQty: Number(p.stockQty)
        })),
        warehouses
    }
}

/** Throws unless the referenced product, warehouse and batch belong to this tenant. */
async function assertTenantRefs(
    tenantId: string,
    refs: { productId: string; warehouseId?: string | null; batchId?: string | null; purchaseOrderId?: string | null }
) {
    await assertRefs(tenantId, {
        product: refs.productId,
        warehouse: refs.warehouseId,
        productBatch: refs.batchId,
        purchaseOrder: refs.purchaseOrderId,
    })
}

/**
 * Creates a new Product Lot / Batch entry with quantity and optional manufacturing / expiry dates.
 */
async function _createBatch(data: {
    productId: string
    warehouseId: string
    batchNumber: string
    initialQty: number
    manufacturingDate?: string | null
    expiryDate?: string | null
    costPrice?: number | null
    supplierBatchNo?: string | null
    notes?: string | null
}) {
    const tenantId = await getTenantWriterId(MODULE)

    if (!data.productId || !data.warehouseId || !data.batchNumber.trim()) {
        throw new Error("Product, Warehouse, and Batch Number are required fields.")
    }

    await assertTenantRefs(tenantId, data)

    if (data.initialQty < 0) {
        throw new Error("Initial lot quantity cannot be negative.")
    }

    const cleanBatchNo = data.batchNumber.trim().toUpperCase()

    // Check for duplicate batch number under tenant + product
    const existing = await prisma.productBatch.findFirst({
        where: {
            tenantId,
            productId: data.productId,
            batchNumber: cleanBatchNo
        }
    })

    if (existing) {
        throw new Error(`Batch '${cleanBatchNo}' already exists for this product. Use a unique lot identifier.`)
    }

    const mfgDate = data.manufacturingDate ? new Date(data.manufacturingDate) : null
    const expDate = data.expiryDate ? new Date(data.expiryDate) : null

    if (mfgDate && expDate && isBefore(expDate, mfgDate)) {
        throw new Error("Expiry date cannot precede manufacturing date.")
    }

    // Determine initial status based on date
    let status: BatchStatus = BatchStatus.ACTIVE
    if (expDate && isBefore(expDate, new Date())) {
        status = BatchStatus.EXPIRED
    }

    const batch = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const created = await tx.productBatch.create({
            data: {
                tenantId,
                productId: data.productId,
                warehouseId: data.warehouseId,
                batchNumber: cleanBatchNo,
                initialQty: data.initialQty,
                currentQty: data.initialQty,
                manufacturingDate: mfgDate,
                expiryDate: expDate,
                status,
                costPrice: data.costPrice != null ? data.costPrice : null,
                supplierBatchNo: data.supplierBatchNo?.trim() || null,
                notes: data.notes?.trim() || null
            }
        })

        // Also record a stock movement log for lot intake if quantity > 0
        if (data.initialQty > 0) {
            const product = await tx.product.findUnique({
                where: { id: data.productId },
                select: { stockQty: true }
            })

            const currentProductStock = product ? Number(product.stockQty) : 0
            const newStock = currentProductStock + data.initialQty

            // Upsert warehouse stock
            await tx.warehouseStock.upsert({
                where: {
                    warehouseId_productId: {
                        warehouseId: data.warehouseId,
                        productId: data.productId
                    }
                },
                update: {
                    quantity: { increment: data.initialQty }
                },
                create: {
                    tenantId,
                    warehouseId: data.warehouseId,
                    productId: data.productId,
                    quantity: data.initialQty,
                    reorderPoint: 10
                }
            })

            // Update master product stock
            await tx.product.update({
                where: { id: data.productId },
                data: { stockQty: newStock }
            })

            // Log movement
            await tx.stockMovement.create({
                data: {
                    tenantId,
                    productId: data.productId,
                    warehouseId: data.warehouseId,
                    type: StockMovementType.IN,
                    quantity: data.initialQty,
                    previousQty: currentProductStock,
                    newQty: newStock,
                    reason: `Lot Receipt / Registration [Batch: ${cleanBatchNo}]`,
                    referenceNo: cleanBatchNo
                }
            })
        }

        return created
    })

    revalidatePath("/inventory")
    return { success: true, batchId: batch.id }
}

/**
 * Updates batch properties (status, notes, expiryDate).
 */
async function _updateBatch(
    id: string,
    data: {
        status?: BatchStatus
        notes?: string | null
        expiryDate?: string | null
    }
) {
    const tenantId = await getTenantWriterId(MODULE)

    const existing = await prisma.productBatch.findFirst({
        where: { id, tenantId }
    })

    if (!existing) {
        throw new Error("Batch record not found or access denied.")
    }

    const updateData: Prisma.ProductBatchUncheckedUpdateInput = {}
    if (data.status) updateData.status = data.status
    if (data.notes !== undefined) updateData.notes = data.notes?.trim() || null
    if (data.expiryDate !== undefined) {
        updateData.expiryDate = data.expiryDate ? new Date(data.expiryDate) : null
    }

    await prisma.productBatch.update({
        where: { id },
        data: updateData
    })

    revalidatePath("/inventory")
    return { success: true }
}

/**
 * Adjusts batch current quantity with reason and logs stock movement audit.
 */
async function _adjustBatchQty(id: string, deltaQty: number, reason: string) {
    const tenantId = await getTenantWriterId(MODULE)

    if (!deltaQty || isNaN(deltaQty)) {
        throw new Error("Valid adjustment quantity delta is required.")
    }

    if (!reason.trim()) {
        throw new Error("Adjustment reason is required for compliance audit.")
    }

    const batch = await prisma.productBatch.findFirst({
        where: { id, tenantId },
        include: { product: true }
    })

    if (!batch) {
        throw new Error("Batch not found.")
    }

    const prevQty = Number(batch.currentQty)
    const newQty = prevQty + deltaQty

    if (newQty < 0) {
        throw new Error(`Cannot reduce batch stock by ${Math.abs(deltaQty)}. Current quantity is ${prevQty}.`)
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        let newStatus = batch.status
        if (newQty === 0 && batch.status === BatchStatus.ACTIVE) {
            newStatus = BatchStatus.DEPLETED
        } else if (newQty > 0 && batch.status === BatchStatus.DEPLETED) {
            newStatus = BatchStatus.ACTIVE
        }

        await tx.productBatch.update({
            where: { id },
            data: {
                currentQty: newQty,
                status: newStatus
            }
        })

        // Adjust warehouse stock
        await tx.warehouseStock.upsert({
            where: {
                warehouseId_productId: {
                    warehouseId: batch.warehouseId,
                    productId: batch.productId
                }
            },
            update: {
                quantity: { increment: deltaQty }
            },
            create: {
                tenantId,
                warehouseId: batch.warehouseId,
                productId: batch.productId,
                quantity: deltaQty > 0 ? deltaQty : 0,
                reorderPoint: 10
            }
        })

        // Adjust master product stock
        const masterStock = Number(batch.product.stockQty)
        const updatedMasterStock = Math.max(0, masterStock + deltaQty)

        await tx.product.update({
            where: { id: batch.productId },
            data: { stockQty: updatedMasterStock }
        })

        // Record movement audit
        await tx.stockMovement.create({
            data: {
                tenantId,
                productId: batch.productId,
                warehouseId: batch.warehouseId,
                type: deltaQty > 0 ? StockMovementType.ADJUSTMENT : StockMovementType.DAMAGE,
                quantity: Math.abs(deltaQty),
                previousQty: masterStock,
                newQty: updatedMasterStock,
                reason: `Batch ${batch.batchNumber} Adjustment: ${reason.trim()}`,
                referenceNo: batch.batchNumber
            }
        })
    })

    revalidatePath("/inventory")
    return { success: true, newQty }
}

/**
 * Initiates an emergency product recall on a specific lot number.
 */
async function _recallBatch(id: string, recallReason: string) {
    const tenantId = await getTenantManagerId(MODULE)

    if (!recallReason.trim()) {
        throw new Error("Reason is required when triggering a lot recall.")
    }

    const batch = await prisma.productBatch.findFirst({
        where: { id, tenantId }
    })

    if (!batch) {
        throw new Error("Batch not found.")
    }

    const timestamp = new Date().toISOString().split("T")[0]
    const updatedNotes = batch.notes
        ? `${batch.notes}\n[RECALLED ${timestamp}]: ${recallReason.trim()}`
        : `[RECALLED ${timestamp}]: ${recallReason.trim()}`

    await prisma.productBatch.update({
        where: { id },
        data: {
            status: BatchStatus.RECALLED,
            notes: updatedNotes
        }
    })

    revalidatePath("/inventory")
    return { success: true }
}

/**
 * Traceability: a batch / lot number with its product, warehouse and stock movements.
 */
export async function getTraceabilityAudit(query: string): Promise<TraceabilityAuditResult> {
    const tenantId = await getTenantId(MODULE)
    const cleanQuery = query.trim().toUpperCase()

    if (!cleanQuery) {
        return { found: false }
    }

    // Find the batch / lot number
    const batch = await prisma.productBatch.findFirst({
        where: {
            tenantId,
            batchNumber: cleanQuery
        },
        include: {
            product: true,
            warehouse: true
        }
    })

    if (batch) {
        const movements = await prisma.stockMovement.findMany({
            where: {
                tenantId,
                productId: batch.productId,
                OR: [{ referenceNo: batch.batchNumber }, { reason: { contains: batch.batchNumber } }]
            },
            include: {
                sourceWarehouse: true
            },
            orderBy: { createdAt: "desc" },
            take: 15
        })

        return {
            found: true,
            type: "BATCH",
            batch: {
                id: batch.id,
                productId: batch.productId,
                productName: batch.product.name,
                productSku: batch.product.sku,
                warehouseId: batch.warehouseId,
                warehouseName: batch.warehouse.name,
                warehouseCode: batch.warehouse.code,
                batchNumber: batch.batchNumber,
                initialQty: Number(batch.initialQty),
                currentQty: Number(batch.currentQty),
                manufacturingDate: batch.manufacturingDate,
                expiryDate: batch.expiryDate,
                status: batch.status,
                costPrice: batch.costPrice ? Number(batch.costPrice) : null,
                supplierBatchNo: batch.supplierBatchNo,
                notes: batch.notes,
                createdAt: batch.createdAt,
                updatedAt: batch.updatedAt,
                daysToExpiry: null
            },
            product: {
                id: batch.product.id,
                name: batch.product.name,
                sku: batch.product.sku,
                barcode: (batch.product.customAttributes as { barcode?: string | null } | null)?.barcode || batch.product.sku || null,
                category: batch.product.category,
                stockQty: Number(batch.product.stockQty)
            },
            movements: movements.map((m) => ({
                id: m.id,
                type: m.type,
                quantity: Number(m.quantity),
                reason: m.reason,
                referenceNo: m.referenceNo,
                warehouseName: m.sourceWarehouse.name,
                createdAt: m.createdAt
            }))
        }
    }

    return { found: false }
}

/* Exported as ActionResult (safeAction): the screen shows the real message; the client calls unwrap() */
export async function createBatch(...args: Parameters<typeof _createBatch>) {
    return safeAction(() => _createBatch(...args))
}
export async function updateBatch(...args: Parameters<typeof _updateBatch>) {
    return safeAction(() => _updateBatch(...args))
}
export async function adjustBatchQty(...args: Parameters<typeof _adjustBatchQty>) {
    return safeAction(() => _adjustBatchQty(...args))
}
export async function recallBatch(...args: Parameters<typeof _recallBatch>) {
    return safeAction(() => _recallBatch(...args))
}
