"use server"

import { assertPlanFeature, planLimitError } from "@/lib/plan-limits"
import type { Prisma } from "@prisma/client"
import { nextSequence } from "@/lib/sequence"
import { moveRentalStock } from "@/lib/stock"
import { prisma } from "@/lib/prisma"
import { syncLedgerIn } from "@/lib/ledger"
import { roundMoney } from "@/lib/gst-engine"
import { assertOpenPeriod } from "@/lib/period-lock"
import { getTenantTaxContext } from "@/lib/tenant-tax"
import { recordContactTransaction } from "@/lib/contact-ledger"
import { nextInvoiceNumber } from "@/lib/invoice-number"
import { buildInvoiceLines, contactPlaceOfSupply } from "@/lib/invoice-lines"
import { isDemoSeedEnabled } from "@/lib/demo-seed"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { revalidatePath } from "next/cache"
import { safeAction } from "@/lib/safe-action"
import { parseSerialList } from "@/lib/serial-list"
import {
    AssetCondition,
    RentalAssetStatus,
    RentalBillingCycle,
    RentalStatus,
    DepositStatus,
    InvoiceType,
    InvoiceStatus,
} from "@prisma/client"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "sales" as const

export interface RentalAssetRecord {
    id: string
    tenantId: string
    assetCode: string
    name: string
    category: string
    serialNumber: string | null
    dailyRate: number
    weeklyRate: number | null
    monthlyRate: number | null
    securityDeposit: number
    condition: AssetCondition
    status: RentalAssetStatus
    warehouseId: string | null
    warehouseName: string | null
    /** The inventory item it was made from, if any */
    productId: string | null
    productName: string | null
    description: string | null
    specifications: Record<string, unknown> | null
    createdAt: Date
    updatedAt: Date
}

export interface RentalAgreementItemRecord {
    id: string
    agreementId: string
    assetId: string
    assetCode: string
    assetName: string
    category: string
    quantity: number
    rate: number
    rentalDays: number
    totalAmount: number
    conditionOut: AssetCondition
    conditionIn: AssetCondition | null
}

export interface RentalAgreementRecord {
    id: string
    tenantId: string
    agreementNumber: string
    contactId: string
    contactName: string
    contactEmail: string | null
    contactPhone: string | null
    startDate: Date
    endDate: Date
    actualReturnDate: Date | null
    billingCycle: RentalBillingCycle
    rentalRate: number
    totalRentalAmount: number
    securityDeposit: number
    depositStatus: DepositStatus
    status: RentalStatus
    invoiceId: string | null
    invoiceNumber: string | null
    terms: string | null
    notes: string | null
    items: RentalAgreementItemRecord[]
    itemsCount: number
    createdAt: Date
    updatedAt: Date
}

export interface RentalReturnRecord {
    id: string
    agreementId: string
    agreementNumber: string
    assetId: string
    assetCode: string
    assetName: string
    customerName: string
    returnDate: Date
    condition: AssetCondition
    damageNotes: string | null
    damageFee: number
    lateFee: number
    depositRefunded: number
    netRefund: number
    inspectedBy: string | null
    createdAt: Date
}

export interface RentalOverviewData {
    stats: {
        totalAssets: number
        availableAssets: number
        rentedAssets: number
        maintenanceAssets: number
        availabilityRate: number
        activeAgreements: number
        overdueAgreements: number
        totalContractValue: number
        totalDepositHeld: number
        totalDamageFeesCollected: number
    }
    agreements: RentalAgreementRecord[]
    assets: RentalAssetRecord[]
    returns: RentalReturnRecord[]
    availableCustomers: Array<{ id: string; name: string; email: string | null; phone: string | null }>
    availableWarehouses: Array<{ id: string; name: string; code: string }>
    /** Active goods from Items, to make rental assets from */
    availableProducts: Array<{ id: string; name: string; sku: string | null; category: string | null; description: string | null }>
}

export interface CreateRentalAssetInput {
    name: string
    category: string
    assetCode?: string
    serialNumber?: string
    dailyRate: number
    weeklyRate?: number
    monthlyRate?: number
    securityDeposit?: number
    condition?: AssetCondition
    status?: RentalAssetStatus
    warehouseId?: string
    /** Inventory item the asset is made from */
    productId?: string
    description?: string
}

export interface UpdateRentalAssetInput {
    name?: string
    category?: string
    serialNumber?: string
    dailyRate?: number
    weeklyRate?: number
    monthlyRate?: number
    securityDeposit?: number
    condition?: AssetCondition
    status?: RentalAssetStatus
    warehouseId?: string
    description?: string
}

export interface CreateRentalAgreementInput {
    contactId: string
    startDate: string
    endDate: string
    billingCycle?: RentalBillingCycle
    terms?: string
    notes?: string
    /** Each line names a rental asset, or an inventory item (an available asset made from it is used, or one is created) */
    items: Array<{
        assetId?: string
        productId?: string
        quantity: number
        rentalDays?: number
        rate?: number
    }>
}

export interface ProcessRentalReturnInput {
    agreementId: string
    assetId: string
    returnDate: string
    condition: AssetCondition
    damageNotes?: string
    damageFee?: number
    lateFee?: number
    depositRefunded?: number
    inspectedBy?: string
}

/**
 * Auto-seed realistic rental assets, agreements, and return records if tenant has 0 assets.
 */
async function autoSeedRentalIfEmpty(tenantId: string) {
    const existingCount = await prisma.rentalAsset.count({
        where: { tenantId }
    })

    if (existingCount > 0) return

    // Find or create default warehouse
    let warehouse = await prisma.warehouse.findFirst({
        where: { tenantId }
    })
    if (!warehouse) {
        warehouse = await prisma.warehouse.create({
            data: {
                tenantId,
                name: "Central Equipment Depot",
                code: "DEPOT-01",
                city: "Mumbai",
                state: "Maharashtra",
                country: "India",
                isDefault: true,
                isActive: true,
            }
        })
    }

    // Find or create a customer
    let contact = await prisma.contact.findFirst({
        where: { tenantId }
    })
    if (!contact) {
        contact = await prisma.contact.create({
            data: {
                tenantId,
                displayName: "Metro Infrastructure Pvt Ltd",
                companyName: "Metro Infrastructure",
                email: "procurement@metroinfra.in",
                phone: "+91 98200 11223",
                customerGroup: "corporate",
            }
        })
    }

    // Seed realistic assets
    const asset1 = await prisma.rentalAsset.create({
        data: {
            tenantId,
            assetCode: "AST-001",
            name: "Caterpillar 320D Hydraulic Excavator",
            category: "Heavy Machinery",
            serialNumber: "CAT-320D-88219",
            dailyRate: 12500,
            weeklyRate: 75000,
            monthlyRate: 280000,
            securityDeposit: 50000,
            condition: AssetCondition.EXCELLENT,
            status: RentalAssetStatus.RENTED,
            warehouseId: warehouse.id,
            description: "20-ton tracked medium excavator with quick-coupler bucket and certified ROPS cab.",
        }
    })

    const asset2 = await prisma.rentalAsset.create({
        data: {
            tenantId,
            assetCode: "AST-002",
            name: "Apple MacBook Pro 16\" M3 Max (64GB)",
            category: "IT Hardware",
            serialNumber: "C02G8901MD6R",
            dailyRate: 1800,
            weeklyRate: 10500,
            monthlyRate: 38000,
            securityDeposit: 20000,
            condition: AssetCondition.EXCELLENT,
            status: RentalAssetStatus.RENTED,
            warehouseId: warehouse.id,
            description: "Studio workstation laptop with 16-core CPU, 40-core GPU, and 2TB high-speed NVMe SSD.",
        }
    })

    const asset3 = await prisma.rentalAsset.create({
        data: {
            tenantId,
            assetCode: "AST-003",
            name: "Yamaha DZR12-D High-Output Audio Rig",
            category: "Audio / Visual",
            serialNumber: "YM-DZR-55102",
            dailyRate: 3500,
            weeklyRate: 20000,
            monthlyRate: 65000,
            securityDeposit: 15000,
            condition: AssetCondition.EXCELLENT,
            status: RentalAssetStatus.AVAILABLE,
            warehouseId: warehouse.id,
            description: "2000W 2-way powered loudspeaker system with onboard 96kHz DSP and Dante networking.",
        }
    })

    await prisma.rentalAsset.create({
        data: {
            tenantId,
            assetCode: "AST-004",
            name: "Mercedes-Benz Sprinter Cargo Van 3500",
            category: "Commercial Fleet",
            serialNumber: "WDB9066571S992",
            dailyRate: 5500,
            weeklyRate: 32000,
            monthlyRate: 110000,
            securityDeposit: 30000,
            condition: AssetCondition.GOOD,
            status: RentalAssetStatus.AVAILABLE,
            warehouseId: warehouse.id,
            description: "High-roof extended cargo van with hydraulic lift gate and GPS telematics tracker.",
        }
    })

    await prisma.rentalAsset.create({
        data: {
            tenantId,
            assetCode: "AST-005",
            name: "Genie GS-1930 Electric Scissor Lift 25ft",
            category: "Industrial Equipment",
            serialNumber: "GS19-109482",
            dailyRate: 4000,
            weeklyRate: 22000,
            monthlyRate: 75000,
            securityDeposit: 25000,
            condition: AssetCondition.UNDER_MAINTENANCE,
            status: RentalAssetStatus.MAINTENANCE,
            warehouseId: warehouse.id,
            description: "Zero-emission indoor slab scissor lift with 500 lbs platform capacity. Scheduled quarterly hydraulic inspection.",
        }
    })

    await prisma.rentalAsset.create({
        data: {
            tenantId,
            assetCode: "AST-006",
            name: "Sony FX6 Full-Frame Cinema Camera Kit",
            category: "Film & Production",
            serialNumber: "SN-FX6-33918",
            dailyRate: 6000,
            weeklyRate: 35000,
            monthlyRate: 120000,
            securityDeposit: 40000,
            condition: AssetCondition.EXCELLENT,
            status: RentalAssetStatus.AVAILABLE,
            warehouseId: warehouse.id,
            description: "4K 120p full-frame cinema package with electronic variable ND, G-Master 24-70mm lens, and V-mount battery pack.",
        }
    })

    // Seed realistic agreements
    const now = new Date()
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000)
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000)
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000)

    // Agreement 1: Active
    const ag1 = await prisma.rentalAgreement.create({
        data: {
            tenantId,
            agreementNumber: "RNT-2026-0001",
            contactId: contact.id,
            startDate: fourteenDaysAgo,
            endDate: sevenDaysFromNow,
            billingCycle: RentalBillingCycle.DAILY,
            rentalRate: 12500,
            totalRentalAmount: 262500, // 21 days * 12500
            securityDeposit: 50000,
            depositStatus: DepositStatus.HELD,
            status: RentalStatus.ACTIVE,
            notes: "Highway interchange excavation contract. Site delivery arranged to Metro Yard 4.",
            terms: "Hirer is responsible for daily fuel, certified operator, and site security. Any mechanical downtime to be notified within 4 hours.",
        }
    })

    await prisma.rentalAgreementItem.create({
        data: {
            tenantId,
            agreementId: ag1.id,
            assetId: asset1.id,
            quantity: 1,
            rate: 12500,
            rentalDays: 21,
            totalAmount: 262500,
            conditionOut: AssetCondition.EXCELLENT,
        }
    })

    // Agreement 2: Overdue
    const ag2 = await prisma.rentalAgreement.create({
        data: {
            tenantId,
            agreementNumber: "RNT-2026-0002",
            contactId: contact.id,
            startDate: tenDaysAgo,
            endDate: threeDaysAgo,
            billingCycle: RentalBillingCycle.DAILY,
            rentalRate: 1800,
            totalRentalAmount: 12600, // 7 days * 1800
            securityDeposit: 20000,
            depositStatus: DepositStatus.HELD,
            status: RentalStatus.OVERDUE,
            notes: "VFX rendering sprint deployment. Client requested extension pending producer approval.",
            terms: "Standard IT equipment lease. Overdue fee of 1.5x daily rate applies beyond agreed return date.",
        }
    })

    await prisma.rentalAgreementItem.create({
        data: {
            tenantId,
            agreementId: ag2.id,
            assetId: asset2.id,
            quantity: 1,
            rate: 1800,
            rentalDays: 7,
            totalAmount: 12600,
            conditionOut: AssetCondition.EXCELLENT,
        }
    })

    // Agreement 3: Returned & Completed with Return Inspection
    const ag3 = await prisma.rentalAgreement.create({
        data: {
            tenantId,
            agreementNumber: "RNT-2026-0003",
            contactId: contact.id,
            startDate: new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000),
            endDate: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
            actualReturnDate: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
            billingCycle: RentalBillingCycle.DAILY,
            rentalRate: 3500,
            totalRentalAmount: 52500, // 15 days * 3500
            securityDeposit: 15000,
            depositStatus: DepositStatus.FULLY_REFUNDED,
            status: RentalStatus.RETURNED,
            notes: "Corporate annual general meeting audio setup.",
        }
    })

    await prisma.rentalAgreementItem.create({
        data: {
            tenantId,
            agreementId: ag3.id,
            assetId: asset3.id,
            quantity: 1,
            rate: 3500,
            rentalDays: 15,
            totalAmount: 52500,
            conditionOut: AssetCondition.EXCELLENT,
            conditionIn: AssetCondition.EXCELLENT,
        }
    })

    await prisma.rentalReturn.create({
        data: {
            tenantId,
            agreementId: ag3.id,
            assetId: asset3.id,
            returnDate: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
            condition: AssetCondition.EXCELLENT,
            damageNotes: "All speakers, flight cases, and XLR cables returned in pristine condition. Zero cosmetic or driver damage.",
            damageFee: 0,
            lateFee: 0,
            depositRefunded: 15000,
            inspectedBy: "Rajesh Sharma (Lead Audio Tech)",
        }
    })
}

/**
 * Fetch rental dashboard overview with telemetry, agreements, assets, and return logs.
 */
export async function getRentalOverview(): Promise<RentalOverviewData> {
    const tenantId = await getTenantId(MODULE)
    if (!tenantId) {
        throw new Error("Unauthorized or unauthenticated tenant context")
    }

    // Auto-seed if empty
    if (isDemoSeedEnabled()) await autoSeedRentalIfEmpty(tenantId)

    // Overdue = active past its end date. Shown here without writing (a page view must not
    // change data); the daily job saves the OVERDUE status (markOverdueRentals).
    const now = new Date()

    // Fetch assets
    const rawAssets = await prisma.rentalAsset.findMany({
        where: { tenantId },
        include: {
            warehouse: {
                select: { id: true, name: true, code: true }
            },
            product: { select: { name: true } },
        },
        orderBy: { assetCode: "asc" }
    })

    const assets: RentalAssetRecord[] = (rawAssets).map((a) => ({
        id: a.id,
        tenantId: a.tenantId,
        assetCode: a.assetCode,
        name: a.name,
        category: a.category,
        serialNumber: a.serialNumber,
        dailyRate: Number(a.dailyRate),
        weeklyRate: a.weeklyRate ? Number(a.weeklyRate) : null,
        monthlyRate: a.monthlyRate ? Number(a.monthlyRate) : null,
        securityDeposit: Number(a.securityDeposit),
        condition: a.condition,
        status: a.status,
        warehouseId: a.warehouseId,
        warehouseName: a.warehouse ? `${a.warehouse.name} (${a.warehouse.code})` : null,
        productId: a.productId,
        productName: a.product?.name ?? null,
        description: a.description,
        specifications: a.specifications as Record<string, unknown> | null,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
    }))

    // Fetch agreements with customer and items
    const rawAgreements = await prisma.rentalAgreement.findMany({
        where: { tenantId },
        include: {
            contact: {
                select: { id: true, displayName: true, email: true, phone: true }
            },
            items: {
                include: {
                    asset: {
                        select: { id: true, assetCode: true, name: true, category: true }
                    }
                }
            }
        },
        orderBy: { createdAt: "desc" }
    })

    // Fetch linked invoices if any
    const invoiceIds = (rawAgreements).map((ag) => ag.invoiceId).filter(Boolean) as string[]
    const invoices = invoiceIds.length > 0
        ? await prisma.invoice.findMany({
            where: { tenantId, id: { in: invoiceIds } },
            select: { id: true, invoiceNumber: true }
        })
        : []
    const invoiceMap = new Map((invoices).map((inv) => [inv.id, inv.invoiceNumber]))

    const agreements: RentalAgreementRecord[] = (rawAgreements).map((ag) => ({
        id: ag.id,
        tenantId: ag.tenantId,
        agreementNumber: ag.agreementNumber,
        contactId: ag.contactId,
        contactName: ag.contact.displayName,
        contactEmail: ag.contact.email,
        contactPhone: ag.contact.phone,
        startDate: ag.startDate,
        endDate: ag.endDate,
        actualReturnDate: ag.actualReturnDate,
        billingCycle: ag.billingCycle,
        rentalRate: Number(ag.rentalRate),
        totalRentalAmount: Number(ag.totalRentalAmount),
        securityDeposit: Number(ag.securityDeposit),
        depositStatus: ag.depositStatus,
        status: ag.status === RentalStatus.ACTIVE && new Date(ag.endDate) < now ? RentalStatus.OVERDUE : ag.status,
        invoiceId: ag.invoiceId,
        invoiceNumber: ag.invoiceId ? invoiceMap.get(ag.invoiceId) || null : null,
        terms: ag.terms,
        notes: ag.notes,
        itemsCount: ag.items.length,
        items: ag.items.map((item) => ({
            id: item.id,
            agreementId: item.agreementId,
            assetId: item.assetId,
            assetCode: item.asset.assetCode,
            assetName: item.asset.name,
            category: item.asset.category,
            quantity: item.quantity,
            rate: Number(item.rate),
            rentalDays: item.rentalDays,
            totalAmount: Number(item.totalAmount),
            conditionOut: item.conditionOut,
            conditionIn: item.conditionIn,
        })),
        createdAt: ag.createdAt,
        updatedAt: ag.updatedAt,
    }))

    // Fetch returns inspection logs
    const rawReturns = await prisma.rentalReturn.findMany({
        where: { tenantId },
        include: {
            agreement: {
                select: {
                    agreementNumber: true,
                    contact: { select: { displayName: true } }
                }
            },
            asset: {
                select: { assetCode: true, name: true }
            }
        },
        orderBy: { returnDate: "desc" }
    })

    const returns: RentalReturnRecord[] = (rawReturns).map((r) => {
        const damageFee = Number(r.damageFee)
        const lateFee = Number(r.lateFee)
        const depositRefunded = Number(r.depositRefunded)
        return {
            id: r.id,
            agreementId: r.agreementId,
            agreementNumber: r.agreement.agreementNumber,
            assetId: r.assetId,
            assetCode: r.asset.assetCode,
            assetName: r.asset.name,
            customerName: r.agreement.contact.displayName,
            returnDate: r.returnDate,
            condition: r.condition,
            damageNotes: r.damageNotes,
            damageFee,
            lateFee,
            depositRefunded,
            netRefund: depositRefunded - (damageFee + lateFee),
            inspectedBy: r.inspectedBy,
            createdAt: r.createdAt,
        }
    })

    // Fetch dropdown data
    const rawCustomers = await prisma.contact.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, displayName: true, email: true, phone: true },
        orderBy: { displayName: "asc" }
    })
    const availableCustomers = (rawCustomers).map((c) => ({
        id: c.id,
        name: c.displayName,
        email: c.email,
        phone: c.phone
    }))

    const rawWarehouses = await prisma.warehouse.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" }
    })
    const availableWarehouses = (rawWarehouses).map((w) => ({
        id: w.id,
        name: w.name,
        code: w.code
    }))

    // shortcut: first 500 goods by name; add a search box if a business has more
    const availableProducts = await prisma.product.findMany({
        where: { tenantId, isActive: true, type: "PRODUCT" },
        select: { id: true, name: true, sku: true, category: true, description: true },
        orderBy: { name: "asc" },
        take: 500,
    })

    // Compute KPI telemetry
    const totalAssets = assets.length
    const availableAssets = assets.filter(a => a.status === RentalAssetStatus.AVAILABLE).length
    const rentedAssets = assets.filter(a => a.status === RentalAssetStatus.RENTED).length
    const maintenanceAssets = assets.filter(a => a.status === RentalAssetStatus.MAINTENANCE).length
    const availabilityRate = totalAssets > 0 ? Math.round((availableAssets / totalAssets) * 100) : 0

    const activeAgreements = agreements.filter(ag => ag.status === RentalStatus.ACTIVE).length
    const overdueAgreements = agreements.filter(ag => ag.status === RentalStatus.OVERDUE).length
    const totalContractValue = agreements
        .filter(ag => ag.status === RentalStatus.ACTIVE || ag.status === RentalStatus.OVERDUE)
        .reduce((sum, ag) => sum + ag.totalRentalAmount, 0)
    const totalDepositHeld = agreements
        .filter(ag => ag.depositStatus === DepositStatus.HELD)
        .reduce((sum, ag) => sum + ag.securityDeposit, 0)
    const totalDamageFeesCollected = returns.reduce((sum, r) => sum + r.damageFee + r.lateFee, 0)

    return {
        stats: {
            totalAssets,
            availableAssets,
            rentedAssets,
            maintenanceAssets,
            availabilityRate,
            activeAgreements,
            overdueAgreements,
            totalContractValue,
            totalDepositHeld,
            totalDamageFeesCollected,
        },
        agreements,
        assets,
        returns,
        availableCustomers,
        availableWarehouses,
        availableProducts,
    }
}

/**
 * Register a new rental asset.
 */
async function _createRentalAsset(input: CreateRentalAssetInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    await assertTenantRefs(tenantId, { warehouse: input.warehouseId, product: input.productId })
    if (!tenantId) throw new Error("Unauthorized tenant context")

    if (!input.name.trim() || !input.category.trim()) {
        throw new Error("Asset name and category are required")
    }
    if (input.productId && !(await prisma.product.findFirst({ where: { id: input.productId, tenantId, type: "PRODUCT", isActive: true }, select: { id: true } }))) {
        throw new Error("Choose an active stock item (not a service)")
    }

    await assertSerialFree(tenantId, input.serialNumber)

    // Generate asset code if not supplied
    let assetCode = input.assetCode?.trim()
    if (!assetCode) {
        assetCode = await nextSequence(prisma, "rentalAsset", tenantId, `AST-`, 3)
    }

    const newAsset = await prisma.rentalAsset.create({
        data: {
            tenantId,
            assetCode,
            name: input.name.trim(),
            category: input.category.trim(),
            serialNumber: input.serialNumber?.trim() || null,
            dailyRate: input.dailyRate,
            weeklyRate: input.weeklyRate || null,
            monthlyRate: input.monthlyRate || null,
            securityDeposit: input.securityDeposit || 0,
            condition: input.condition || AssetCondition.EXCELLENT,
            status: input.status || RentalAssetStatus.AVAILABLE,
            warehouseId: input.warehouseId || null,
            productId: input.productId || null,
            description: input.description?.trim() || null,
        }
    })

    revalidatePath("/sales/rental")
    return newAsset
}

const MAX_BULK_UNITS = 500

/** Items rental units can be made from in bulk, with how many more units each can take (one unit = one piece in stock; rented units have left stock) */
async function _getBulkUnitItems() {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    const [items, held] = await Promise.all([
        prisma.product.findMany({ where: { tenantId, type: "PRODUCT", isActive: true, OR: [{ serialNo: null }, { serialNo: "" }] }, select: { id: true, name: true, category: true, description: true, stockQty: true }, orderBy: { name: "asc" } }),
        prisma.rentalAsset.groupBy({ by: ["productId"], where: { tenantId, productId: { not: null }, status: { notIn: ["RETIRED", "RENTED"] } }, _count: { _all: true } }),
    ])
    const heldOf = new Map(held.map((h) => [h.productId, h._count._all]))
    return items.map((i) => ({ id: i.id, name: i.name, category: i.category, description: i.description, room: Math.max(0, Math.floor(Number(i.stockQty)) - (heldOf.get(i.id) ?? 0)) }))
}

export interface BulkUnitsInput {
    /** The inventory item the units are pieces of; empty for units not kept in inventory */
    productId?: string | null
    name: string
    category: string
    dailyRate: number
    description?: string | null
    /** Serial numbers, one a line (or comma separated) */
    serials: string
}

/**
 * Add units in bulk (Rental fleet): one unit per serial number, in one go. Units of an inventory
 * item in stock (not rented, not retired) can't outnumber its pieces in stock, and an
 * item that carries its own serial number is one piece, so it isn't offered.
 */
async function _createRentalUnitsBulk(input: BulkUnitsInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    const productId = input.productId || null
    await assertTenantRefs(tenantId, { product: productId })
    const name = String(input.name ?? "").trim().slice(0, 200)
    const category = String(input.category ?? "").trim().slice(0, 100)
    if (!name || !category) throw new Error("Enter the unit name and category")
    const dailyRate = Number(input.dailyRate)
    if (!Number.isFinite(dailyRate) || dailyRate < 0) throw new Error("Enter a daily rate of 0 or more")
    const { serials, repeated } = parseSerialList(String(input.serials ?? ""))
    if (repeated.length) throw new Error(`Listed twice: ${repeated.slice(0, 5).join(", ")}${repeated.length > 5 ? "…" : ""}`)
    if (!serials.length) throw new Error("Enter at least one serial number")
    if (serials.length > MAX_BULK_UNITS) throw new Error(`At most ${MAX_BULK_UNITS} units at a time`)
    if (serials.some((s) => s.length > 100)) throw new Error("A serial number is longer than 100 characters")

    const created = await prisma.$transaction(async (tx) => {
        if (productId) {
            const item = await tx.product.findFirst({ where: { id: productId, tenantId, type: "PRODUCT", isActive: true }, select: { stockQty: true, serialNo: true } })
            if (!item) throw new Error("Choose an active stock item (not a service)")
            if (item.serialNo?.trim()) throw new Error("This item carries its own serial number: it is one piece, not a batch")
            const held = await tx.rentalAsset.count({ where: { tenantId, productId, status: { notIn: ["RETIRED", "RENTED"] } } })
            const room = Math.floor(Number(item.stockQty)) - held
            if (serials.length > room) throw new Error(`This item has room for ${Math.max(0, room)} more unit${room === 1 ? "" : "s"} (one unit for each piece in stock)`)
        }
        const taken = await tx.rentalAsset.findMany({ where: { tenantId, serialNumber: { in: serials, mode: "insensitive" } }, select: { serialNumber: true, assetCode: true }, take: 5 })
        if (taken.length) throw new Error(`Already on a unit: ${taken.map((t) => `${t.serialNumber} (${t.assetCode})`).join(", ")}`)
        // A serial recorded on an inventory item or in Batch & serial belongs to that item's piece, not a new unit
        const [onItem, inBatch] = await Promise.all([
            tx.product.findFirst({ where: { tenantId, serialNo: { in: serials, mode: "insensitive" } }, select: { serialNo: true, name: true } }),
            tx.productSerial.findFirst({ where: { tenantId, serialNumber: { in: serials, mode: "insensitive" } }, select: { serialNumber: true, product: { select: { name: true } } } }),
        ])
        if (onItem) throw new Error(`${onItem.serialNo} is the serial number of ${onItem.name} in inventory`)
        if (inBatch) throw new Error(`${inBatch.serialNumber} is the serial number of ${inBatch.product.name} in inventory`)
        const codes: string[] = []
        for (const serialNumber of serials) {
            const u = await tx.rentalAsset.create({
                data: { tenantId, assetCode: await nextSequence(tx, "rentalAsset", tenantId, "AST-", 3), name, category, serialNumber, dailyRate, productId, description: input.description?.trim().slice(0, 1000) || null },
                select: { assetCode: true },
            })
            codes.push(u.assetCode)
        }
        return codes
    }, { timeout: 60_000, maxWait: 15_000 })

    revalidatePath("/sales/rental")
    return { count: created.length, first: created[0], last: created.at(-1)! }
}

export async function getBulkUnitItems() {
    return safeAction(() => _getBulkUnitItems())
}
export async function createRentalUnitsBulk(...args: Parameters<typeof _createRentalUnitsBulk>) {
    return safeAction(() => _createRentalUnitsBulk(...args))
}

/** A serial number belongs to one unit of the business (unique in the database too): say which unit has it */
async function assertSerialFree(tenantId: string, serial: string | null | undefined, exceptId?: string) {
    const s = serial?.trim()
    if (!s) return
    const taken = await prisma.rentalAsset.findFirst({ where: { tenantId, serialNumber: { equals: s, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { assetCode: true } })
    if (taken) throw new Error(`Serial number ${s} is already on ${taken.assetCode}`)
}

/**
 * Update an existing rental asset.
 */
async function _updateRentalAsset(id: string, input: UpdateRentalAssetInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertTenantRefs(tenantId, { warehouse: input.warehouseId })
    if (!tenantId) throw new Error("Unauthorized tenant context")
    if (input.serialNumber !== undefined) await assertSerialFree(tenantId, input.serialNumber, id)
    if (input.status !== undefined) {
        // Out and back only through a rental invoice or agreement, so stock and hires stay right
        const current = await prisma.rentalAsset.findFirst({ where: { id, tenantId }, select: { status: true } })
        if (current && current.status !== input.status && (current.status === RentalAssetStatus.RENTED || input.status === RentalAssetStatus.RENTED)) {
            throw new Error("A unit goes out and comes back through its rental, not by changing its status here")
        }
    }

    const updated = await prisma.rentalAsset.update({
        where: { id, tenantId },
        data: {
            ...(input.name !== undefined && { name: input.name.trim() }),
            ...(input.category !== undefined && { category: input.category.trim() }),
            ...(input.serialNumber !== undefined && { serialNumber: input.serialNumber.trim() || null }),
            ...(input.dailyRate !== undefined && { dailyRate: input.dailyRate }),
            ...(input.weeklyRate !== undefined && { weeklyRate: input.weeklyRate || null }),
            ...(input.monthlyRate !== undefined && { monthlyRate: input.monthlyRate || null }),
            ...(input.securityDeposit !== undefined && { securityDeposit: input.securityDeposit }),
            ...(input.condition !== undefined && { condition: input.condition }),
            ...(input.status !== undefined && { status: input.status }),
            ...(input.warehouseId !== undefined && { warehouseId: input.warehouseId || null }),
            ...(input.description !== undefined && { description: input.description.trim() || null }),
        }
    })

    revalidatePath("/sales/rental")
    return updated
}

/**
 * Delete an asset (only if not currently rented or linked to active agreements).
 */
async function _deleteRentalAsset(id: string) {
    const tenantId = await getTenantManagerId(MODULE)
    if (!tenantId) throw new Error("Unauthorized tenant context")

    const asset = await prisma.rentalAsset.findUnique({
        where: { id, tenantId },
        include: {
            agreementItems: {
                include: {
                    agreement: { select: { status: true } }
                }
            }
        }
    })

    if (!asset) throw new Error("Asset not found")

    const hasActiveAgreements = (asset.agreementItems).some(
        (item) => item.agreement.status === RentalStatus.ACTIVE || item.agreement.status === RentalStatus.OVERDUE
    )

    if (hasActiveAgreements || asset.status === RentalAssetStatus.RENTED) {
        throw new Error("Cannot delete asset that is currently rented or linked to an active agreement")
    }

    // Rental invoices keep the units they rented (their serials stay on the invoice): retire it instead
    if ((await prisma.invoiceLineUnit.count({ where: { tenantId, assetId: id } })) || (await prisma.rentalHire.count({ where: { tenantId, assetId: id } }))) {
        throw new Error("This unit is on rental invoices, so it can't be deleted. Set its status to Retired instead.")
    }

    await prisma.rentalAsset.delete({
        where: { id, tenantId }
    })

    revalidatePath("/sales/rental")
    return { success: true }
}

/**
 * Create a new rental agreement with asset checkout.
 */
async function _createRentalAgreement(input: CreateRentalAgreementInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    await assertTenantRefs(tenantId, {
        contact: input.contactId,
        rentalAsset: input.items.flatMap((i) => (i.assetId ? [i.assetId] : [])),
        product: input.items.flatMap((i) => (i.productId ? [i.productId] : [])),
    })
    if (!tenantId) throw new Error("Unauthorized tenant context")

    if (!input.contactId) throw new Error("Customer contact is required")
    if (!input.startDate || !input.endDate) throw new Error("Start date and end date are required")
    if (!input.items || input.items.length === 0) throw new Error("At least one rental asset must be selected")

    const startDate = new Date(input.startDate)
    const endDate = new Date(input.endDate)
    if (endDate <= startDate) {
        throw new Error("End date must be after start date")
    }

    // Compute duration in days
    const diffTime = Math.abs(endDate.getTime() - startDate.getTime())
    const diffDays = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)))

    for (const item of input.items) {
        if (!item.assetId === !item.productId) throw new Error("Each line needs a rental asset or an inventory item")
        if (!(Number(item.quantity ?? 1) > 0)) throw new Error("Quantity must be more than 0")
        // One line = one asset checked out
        if (item.productId && Number(item.quantity ?? 1) !== 1) throw new Error("Add each unit of an inventory item as its own line")
        if (item.productId && !(Number(item.rate) > 0)) throw new Error("Enter a daily rate for each inventory item")
    }

    const agreement = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const agreementNumber = await nextSequence(tx, "rentalAgreement", tenantId, `RNT-${new Date().getFullYear()}-`, 4)

        // Lines that name an inventory item use an available asset made from it, or a new one
        const usedAssetIds = new Set(input.items.flatMap((i) => (i.assetId ? [i.assetId] : [])))
        const lines: Array<{ assetId: string; quantity: number; rentalDays?: number; rate?: number }> = []
        for (const item of input.items) {
            if (item.assetId) {
                lines.push({ ...item, assetId: item.assetId })
                continue
            }
            const existing = await tx.rentalAsset.findFirst({
                where: { tenantId, productId: item.productId, status: RentalAssetStatus.AVAILABLE, id: { notIn: [...usedAssetIds] } },
                orderBy: { assetCode: "asc" },
            })
            let assetId = existing?.id
            if (!assetId) {
                const product = await tx.product.findFirst({
                    where: { id: item.productId, tenantId, type: "PRODUCT", isActive: true },
                    select: { id: true, name: true, category: true, description: true, stockQty: true },
                })
                if (!product) throw new Error("Choose an active stock item (not a service)")
                // Each rental asset made from an item stands for one unit; units out on rent have already left stock
                const inStock = await tx.rentalAsset.count({ where: { tenantId, productId: product.id, status: { notIn: [RentalAssetStatus.RETIRED, RentalAssetStatus.RENTED] } } })
                if (inStock >= Number(product.stockQty)) {
                    throw new Error(`No free units of ${product.name}: ${Number(product.stockQty)} in stock, ${inStock} already rental assets. Add stock in Inventory or free an asset.`)
                }
                const created = await tx.rentalAsset.create({
                    data: {
                        tenantId,
                        assetCode: await nextSequence(tx, "rentalAsset", tenantId, `AST-`, 3),
                        name: product.name,
                        category: product.category?.trim() || "General",
                        dailyRate: Number(item.rate),
                        productId: product.id,
                        description: product.description,
                    },
                })
                assetId = created.id
            }
            usedAssetIds.add(assetId)
            lines.push({ quantity: item.quantity, rentalDays: item.rentalDays, rate: item.rate, assetId })
        }

        // Fetch assets to verify availability and rates
        const assets = await tx.rentalAsset.findMany({
            where: { tenantId, id: { in: lines.map((l) => l.assetId) } }
        })
        const assetMap = new Map((assets).map((a) => [a.id, a]))

        let totalRentalAmount = 0
        let totalDeposit = 0

        const itemsToCreate = lines.map(item => {
            const asset = assetMap.get(item.assetId)
            if (!asset) throw new Error(`Asset ID ${item.assetId} not found`)
            if (asset.status === RentalAssetStatus.RENTED) {
                throw new Error(`Asset ${asset.name} (${asset.assetCode}) is currently rented out`)
            }
            if (asset.status === RentalAssetStatus.MAINTENANCE) {
                throw new Error(`Asset ${asset.name} (${asset.assetCode}) is under maintenance`)
            }

            const quantity = item.quantity || 1
            const rate = item.rate !== undefined ? item.rate : Number(asset.dailyRate)
            const days = item.rentalDays || diffDays
            const itemTotal = rate * days * quantity

            totalRentalAmount += itemTotal
            totalDeposit += Number(asset.securityDeposit) * quantity

            return {
                assetId: asset.id,
                quantity,
                rate,
                rentalDays: days,
                totalAmount: itemTotal,
                conditionOut: asset.condition,
            }
        })

        const ag = await tx.rentalAgreement.create({
            data: {
                tenantId,
                agreementNumber,
                contactId: input.contactId,
                startDate,
                endDate,
                billingCycle: input.billingCycle || RentalBillingCycle.DAILY,
                rentalRate: totalRentalAmount / diffDays,
                totalRentalAmount,
                securityDeposit: totalDeposit,
                depositStatus: totalDeposit > 0 ? DepositStatus.HELD : DepositStatus.FULLY_REFUNDED,
                status: RentalStatus.ACTIVE,
                terms: input.terms?.trim() || null,
                notes: input.notes?.trim() || null,
                items: {
                    create: itemsToCreate.map(item => ({
                        tenantId,
                        assetId: item.assetId,
                        quantity: item.quantity,
                        rate: item.rate,
                        rentalDays: item.rentalDays,
                        totalAmount: item.totalAmount,
                        conditionOut: item.conditionOut,
                    }))
                }
            }
        })

        // Mark checked-out assets as RENTED; the condition makes a second agreement saved at the same moment fail instead of double-booking
        for (const item of itemsToCreate) {
            const { count } = await tx.rentalAsset.updateMany({
                where: { id: item.assetId, tenantId, status: RentalAssetStatus.AVAILABLE },
                data: { status: RentalAssetStatus.RENTED }
            })
            if (count === 0) throw new Error("An asset on this agreement isn't free to rent (rented out, in maintenance or retired). Refresh and try again.")
            await moveRentalStock(tx, tenantId, assetMap.get(item.assetId)!, agreementNumber, "out")
        }

        return ag
    })

    revalidatePath("/sales/rental")
    return agreement
}

/**
 * Update rental agreement status (e.g. Cancel).
 */
async function _updateRentalAgreementStatus(id: string, status: RentalStatus) {
    const tenantId = await getTenantWriterId(MODULE)
    if (!tenantId) throw new Error("Unauthorized tenant context")

    const agreement = await prisma.rentalAgreement.findUnique({
        where: { id, tenantId },
        include: { items: true }
    })
    if (!agreement) throw new Error("Agreement not found")
    if (status === RentalStatus.CANCELLED && (agreement.status === RentalStatus.RETURNED || agreement.status === RentalStatus.CANCELLED)) {
        throw new Error(`This agreement is already ${agreement.status.toLowerCase()}.`)
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        await tx.rentalAgreement.update({
            where: { id, tenantId },
            data: { status }
        })

        // If cancelled, assets not yet returned are free again and their units go back into stock
        if (status === RentalStatus.CANCELLED) {
            for (const item of agreement.items.filter((i) => i.conditionIn === null)) {
                const asset = await tx.rentalAsset.update({
                    where: { id: item.assetId, tenantId },
                    data: { status: RentalAssetStatus.AVAILABLE }
                })
                await moveRentalStock(tx, tenantId, asset, agreement.agreementNumber, "back")
            }
        }
    })

    revalidatePath("/sales/rental")
    return { success: true }
}

/**
 * Process rental return and damage inspection.
 */
async function _processRentalReturn(input: ProcessRentalReturnInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertTenantRefs(tenantId, { rentalAsset: input.assetId })
    if (!tenantId) throw new Error("Unauthorized tenant context")

    const agreement = await prisma.rentalAgreement.findUnique({
        where: { id: input.agreementId, tenantId },
        include: { items: true }
    })
    if (!agreement) throw new Error("Agreement not found")
    if (agreement.status === RentalStatus.RETURNED || agreement.status === RentalStatus.CANCELLED) {
        throw new Error(`This agreement is already ${agreement.status.toLowerCase()}.`)
    }
    if (!agreement.items.some((i: { assetId: string }) => i.assetId === input.assetId)) {
        throw new Error("This asset isn't on the agreement")
    }
    if (await prisma.rentalReturn.count({ where: { tenantId, agreementId: agreement.id, assetId: input.assetId } })) {
        throw new Error("This asset has already been returned")
    }

    const returnDate = new Date(input.returnDate || new Date())
    if (Number.isNaN(returnDate.getTime())) throw new Error("Choose a valid return date")
    const damageFee = Number(input.damageFee || 0)
    const lateFee = Number(input.lateFee || 0)
    if (!(damageFee >= 0) || !(lateFee >= 0)) throw new Error("Fees can't be negative")
    const totalDeposit = Number(agreement.securityDeposit)
    const depositRefunded = input.depositRefunded !== undefined
        ? Number(input.depositRefunded)
        : Math.max(0, totalDeposit - (damageFee + lateFee))
    if (!(depositRefunded >= 0) || depositRefunded > totalDeposit) {
        throw new Error(`Deposit refunded must be between 0 and the deposit held (${totalDeposit})`)
    }

    // Determine deposit status
    let depositStatus = agreement.depositStatus
    if (depositRefunded >= totalDeposit) {
        depositStatus = DepositStatus.FULLY_REFUNDED
    } else if (depositRefunded > 0) {
        depositStatus = DepositStatus.PARTIALLY_REFUNDED
    } else if (totalDeposit > 0) {
        depositStatus = DepositStatus.FORFEITED
    }

    // Determine target asset status based on condition
    let newAssetStatus: RentalAssetStatus = RentalAssetStatus.AVAILABLE
    if (input.condition === AssetCondition.DAMAGED || input.condition === AssetCondition.UNDER_MAINTENANCE) {
        newAssetStatus = RentalAssetStatus.MAINTENANCE
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // 1. Create return record
        await tx.rentalReturn.create({
            data: {
                tenantId,
                agreementId: input.agreementId,
                assetId: input.assetId,
                returnDate,
                condition: input.condition,
                damageNotes: input.damageNotes?.trim() || null,
                damageFee,
                lateFee,
                depositRefunded,
                inspectedBy: input.inspectedBy?.trim() || null,
            }
        })

        // 2. Update agreement item conditionIn
        await tx.rentalAgreementItem.updateMany({
            where: {
                agreementId: input.agreementId,
                assetId: input.assetId,
                tenantId
            },
            data: {
                conditionIn: input.condition
            }
        })

        // 3. Update asset status and condition; a unit made from an inventory item is back in stock
        const asset = await tx.rentalAsset.update({
            where: { id: input.assetId, tenantId },
            data: {
                status: newAssetStatus,
                condition: input.condition
            }
        })
        await moveRentalStock(tx, tenantId, asset, agreement.agreementNumber, "back")

        // 4. Check if all items for this agreement are returned
        const allItems = await tx.rentalAgreementItem.findMany({
            where: { agreementId: input.agreementId, tenantId }
        })
        const allReturned = (allItems).every((item) => item.conditionIn !== null)

        if (allReturned) {
            await tx.rentalAgreement.update({
                where: { id: input.agreementId, tenantId },
                data: {
                    status: RentalStatus.RETURNED,
                    actualReturnDate: returnDate,
                    depositStatus,
                }
            })
        } else {
            await tx.rentalAgreement.update({
                where: { id: input.agreementId, tenantId },
                data: { depositStatus }
            })
        }
    })

    revalidatePath("/sales/rental")
    return { success: true }
}

/**
 * Convert a rental agreement to an official Sales Invoice in `/sales/invoices`.
 */
async function _convertAgreementToInvoice(agreementId: string) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, "rentals")
    if (!tenantId) throw new Error("Unauthorized tenant context")

    const agreement = await prisma.rentalAgreement.findUnique({
        where: { id: agreementId, tenantId },
        include: {
            contact: true,
            items: {
                include: {
                    asset: true
                }
            },
            returns: true
        }
    })

    if (!agreement) throw new Error("Agreement not found")
    if (agreement.invoiceId) {
        throw new Error("An invoice has already been generated for this rental agreement")
    }

    const billTo = {
        name: agreement.contact.displayName,
        email: agreement.contact.email,
        phone: agreement.contact.phone,
        address: agreement.contact.billingAddress || null,
        gstin: agreement.contact.gstin || null,
    }

    const invoiceDate = new Date()
    await assertOpenPeriod(tenantId, invoiceDate)
    const limit = await planLimitError(tenantId, "invoicesPerMonth")
    if (limit) throw new Error(limit)

    const returns = agreement.returns as { damageFee: unknown; lateFee: unknown }[]
    const lateFees = roundMoney(returns.reduce((sum, r) => sum + Number(r.lateFee || 0), 0))
    const damageFees = roundMoney(returns.reduce((sum, r) => sum + Number(r.damageFee || 0), 0))
    // SAC codes are Indian; other countries print none
    const india = (await getTenantTaxContext(tenantId)).regime.mode === "IN_GST"

    // Tax follows the business's country (India: CGST+SGST or IGST; elsewhere VAT/GST)
    const placeOfSupply = contactPlaceOfSupply(agreement.contact)
    const built = await buildInvoiceLines(tenantId, [
        ...(agreement.items as { quantity: unknown; rentalDays: number; totalAmount: unknown; asset: { name: string; assetCode: string } }[]).map((item) => {
            const qty = Number(item.quantity) || 1
            return {
                description: `Rental: ${item.asset.name} (${item.asset.assetCode}) - ${item.rentalDays} Days`,
                hsnSacCode: india ? "9973" : null, // SAC: leasing or rental services
                quantity: qty,
                unitPrice: Math.round((Number(item.totalAmount) / qty) * 100) / 100,
            }
        }),
        // Late and damage fees are taxed at the business's own rate, like the rental (owner decision 2026-12-07: damage carries 18% GST in India)
        ...(lateFees > 0
            ? [{ description: `Late return fee (agreement ${agreement.agreementNumber})`, hsnSacCode: india ? "9973" : null, quantity: 1, unitPrice: lateFees }]
            : []),
        ...(damageFees > 0
            ? [{ description: `Damage charge (agreement ${agreement.agreementNumber})`, hsnSacCode: india ? "9973" : null, quantity: 1, unitPrice: damageFees }]
            : []),
    ], placeOfSupply)
    const invoiceNumber = await nextInvoiceNumber(tenantId)

    const newInvoice = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const inv = await tx.invoice.create({
            data: {
                tenantId,
                contactId: agreement.contactId,
                invoiceNumber,
                type: InvoiceType.TAX_INVOICE,
                status: InvoiceStatus.SENT,
                invoiceDate,
                dueDate: new Date(invoiceDate.getTime() + 30 * 24 * 60 * 60 * 1000), // Net 30
                billTo,
                placeOfSupply,
                subtotal: built.subtotal,
                taxAmount: built.taxAmount,
                discount: 0,
                total: built.total,
                currencyCode: built.currencyCode,
                notes: `Generated from Rental Agreement #${agreement.agreementNumber}`,
                terms: agreement.terms || "Payment due within 30 days of invoice date.",
                items: { create: built.items },
            }
        })

        // Link back to the agreement, once: a second click at the same moment finds it billed and undoes its invoice
        const linked = await tx.rentalAgreement.updateMany({
            where: { id: agreementId, tenantId, invoiceId: null },
            data: { invoiceId: inv.id }
        })
        if (linked.count !== 1) throw new Error("An invoice has already been generated for this rental agreement")

        // As every invoice save: customer statement and journal in the same transaction
        await recordContactTransaction(tenantId, { contactId: agreement.contactId, type: "INVOICE", amount: built.total, currencyCode: built.currencyCode, referenceId: inv.id, description: `Invoice ${invoiceNumber} (rental ${agreement.agreementNumber})`, date: invoiceDate }, tx)
        await syncLedgerIn(tx, tenantId, { kind: "invoice", id: inv.id })
        return inv
    }, { timeout: 30_000 })

    revalidatePath("/sales/rental")
    revalidatePath("/sales/invoices")
    return newInvoice
}

/* Exported as ActionResult (safeAction): the screen shows the real message; the client calls unwrap() */
export async function createRentalAsset(...args: Parameters<typeof _createRentalAsset>) {
    return safeAction(() => _createRentalAsset(...args))
}
export async function updateRentalAsset(...args: Parameters<typeof _updateRentalAsset>) {
    return safeAction(() => _updateRentalAsset(...args))
}
export async function deleteRentalAsset(...args: Parameters<typeof _deleteRentalAsset>) {
    return safeAction(() => _deleteRentalAsset(...args))
}
export async function createRentalAgreement(...args: Parameters<typeof _createRentalAgreement>) {
    return safeAction(() => _createRentalAgreement(...args))
}
export async function updateRentalAgreementStatus(...args: Parameters<typeof _updateRentalAgreementStatus>) {
    return safeAction(() => _updateRentalAgreementStatus(...args))
}
export async function processRentalReturn(...args: Parameters<typeof _processRentalReturn>) {
    return safeAction(() => _processRentalReturn(...args))
}

// Return ActionResult so the screen can show the real message (Next.js hides thrown ones)
export async function convertAgreementToInvoice(...args: Parameters<typeof _convertAgreementToInvoice>) {
    return safeAction(() => _convertAgreementToInvoice(...args))
}
