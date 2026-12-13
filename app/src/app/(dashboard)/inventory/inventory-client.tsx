"use client"

import Link from "next/link"
import { unwrap } from "@/lib/action-result"
import { useState, useTransition, useEffect } from "react"
import { useTaxRegime } from "@/hooks/use-tax-regime"
import { useRouter } from "next/navigation"
import { 
    Warehouse as WarehouseIcon, 
    Package, 
    Layers, 
    AlertTriangle, 
    TrendingUp, 
    ArrowUpDown, 
    Plus, 
    RefreshCw, 
    Search, 
    Building2, 
    MapPin, 
    Phone, 
    User, 
    Boxes, 
    CheckCircle2, 
    History, 
    AlertCircle, 
    Loader2,
    MoveRight,
    Pencil,
    Printer,
    ScanLine,
    Barcode as BarcodeIcon,
    QrCode as QrIcon,
    BarChart3,
    Download,
    Percent,
    Flame,
    CircleDollarSign,
} from "lucide-react"
import Papa from "papaparse"

import { BarcodeDisplay } from "@/components/inventory/barcode-display"
import { BarcodeLabelPrinter } from "@/components/inventory/barcode-label-printer"
import { BarcodeScannerModal } from "@/components/inventory/barcode-scanner-modal"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { format } from "date-fns"
import { toast } from "sonner"
import { 
    InventoryOverviewData, 
    InventoryProduct, 
    InventoryReportsResult,
    getInventoryReportsData,
    adjustStock, 
    transferStock 
} from "@/app/actions/inventory"
import { BatchSerialOverviewData } from "@/app/actions/batch-serial"
import { BatchSerialTab } from "@/components/inventory/batch-serial-tab"
import { errorMessage } from "@/lib/utils"
import { StockMovementType } from "@prisma/client"
import { RequireRole } from "@/components/auth/role-context"
import { PARKED_INVENTORY_TAB, PARKED_MODULES_ENABLED } from "@/lib/features"

type InventoryTab = "stocks" | "warehouses" | "movements" | "alerts" | "barcodes" | "reports" | "batch-serial"

interface InventoryClientProps {
    initialData: InventoryOverviewData
    initialReportsData?: InventoryReportsResult
    initialBatchSerialData?: BatchSerialOverviewData
    initialTab?: string
}

export function InventoryClient({ initialData, initialReportsData, initialBatchSerialData, initialTab }: InventoryClientProps) {
    const { formatMoney } = useTaxRegime()
    const router = useRouter()
    const [, startTransition] = useTransition()
    // ?tab=batch-serial falls back to stock levels while Batch & serial is switched off
    const [activeTab, setActiveTab] = useState<InventoryTab>(
        initialTab && !(initialTab === PARKED_INVENTORY_TAB && !PARKED_MODULES_ENABLED) ? (initialTab as InventoryTab) : "stocks"
    )

    const [batchSerialData, setBatchSerialData] = useState<BatchSerialOverviewData>(initialBatchSerialData || {
        telemetry: {
            totalBatches: 0,
            activeBatches: 0,
            expiringSoonBatches: 0,
            expiredBatches: 0,
            recalledBatches: 0,
            totalSerials: 0,
            availableSerials: 0,
            allocatedSerials: 0,
            soldSerials: 0,
            defectiveSerials: 0,
            maintenanceSerials: 0
        },
        batches: [],
        serials: [],
        products: [],
        warehouses: []
    })

    useEffect(() => {
        if (initialBatchSerialData) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing fresh server props after router.refresh()
            setBatchSerialData(initialBatchSerialData)
        }
    }, [initialBatchSerialData])

    // Reports Studio State
    const [reportsData, setReportsData] = useState<InventoryReportsResult>(initialReportsData || {
        kpis: {
            totalAssetCostValue: 0,
            totalRetailValue: 0,
            potentialGrossProfit: 0,
            grossMarginPercent: 0,
            totalTrackedSKUs: 0,
            deficitSKUCount: 0
        },
        valuationReport: [],
        velocityReport: [],
        matrixReport: { warehouses: [], rows: [] }
    })
    const [reportsTimeRange, setReportsTimeRange] = useState<"30d" | "90d" | "365d" | "all">("30d")
    const [reportsSubView, setReportsSubView] = useState<"valuation" | "velocity" | "matrix">("valuation")
    const [reportsCategoryFilter, setReportsCategoryFilter] = useState<string>("all")
    const [reportsStatusFilter, setReportsStatusFilter] = useState<string>("all")
    const [reportsSearchQuery, setReportsSearchQuery] = useState<string>("")
    const [isLoadingReports, setIsLoadingReports] = useState(false)

    const handleTimeRangeChange = async (range: "30d" | "90d" | "365d" | "all") => {
        setReportsTimeRange(range)
        setIsLoadingReports(true)
        try {
            const res = await getInventoryReportsData(range)
            setReportsData(res)
        } catch (e) {
            console.error("Error updating reports:", e)
            toast.error("Failed to load inventory reports data")
        } finally {
            setIsLoadingReports(false)
        }
    }

    const reportCategories = Array.from(new Set(reportsData.valuationReport.map(item => item.category || "General")))

    const exportValuationCsv = () => {
        try {
            const rows = reportsData.valuationReport.map(item => ({
                "SKU": item.sku || "",
                "Product Name": item.productName,
                "Category": item.category,
                "On Hand Stock": item.stockQty,
                "Unit": item.unit,
                "Cost Price": item.costPrice,
                "Total Cost Basis": item.totalCostValue,
                "Retail Selling Price": item.sellingPrice,
                "Total Retail Value": item.totalRetailValue,
                "Potential Gross Profit": item.potentialMarginAmount,
                "Gross Margin (%)": `${item.potentialMarginPercent}%`,
                "Status": item.status,
            }))
            const csv = Papa.unparse(rows)
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
            const url = URL.createObjectURL(blob)
            const link = document.createElement("a")
            link.href = url
            link.setAttribute("download", `stock_valuation_report_${new Date().toISOString().split("T")[0]}.csv`)
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
            toast.success("Stock valuation report exported successfully")
        } catch (err) {
            console.error("Valuation export error:", err)
            toast.error("Failed to export valuation CSV")
        }
    }

    const exportVelocityCsv = () => {
        try {
            const rows = reportsData.velocityReport.map(item => ({
                "SKU": item.sku || "",
                "Product Name": item.productName,
                "Category": item.category,
                "Current Stock": item.currentStock,
                "Inflow (Receipts/Returns)": item.totalInflow,
                "Outflow (Dispatches/Sales)": item.totalOutflow,
                "Net Movement": item.netChange,
                "Logged Movements": item.movementCount,
                "Turnover Velocity": item.turnoverVelocity,
            }))
            const csv = Papa.unparse(rows)
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
            const url = URL.createObjectURL(blob)
            const link = document.createElement("a")
            link.href = url
            link.setAttribute("download", `stock_turnover_velocity_${reportsTimeRange}_${new Date().toISOString().split("T")[0]}.csv`)
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
            toast.success("Turnover velocity report exported successfully")
        } catch (err) {
            console.error("Velocity export error:", err)
            toast.error("Failed to export velocity CSV")
        }
    }

    const exportMatrixCsv = () => {
        try {
            const warehouses = reportsData.matrixReport.warehouses
            const rows = reportsData.matrixReport.rows.map(row => {
                const depotCols: Record<string, number> = {}
                warehouses.forEach(w => {
                    depotCols[`${w.name} (${w.code})`] = row.depotQuantities[w.id] || 0
                })
                return {
                    "SKU": row.sku || "",
                    "Product Name": row.productName,
                    "Category": row.category,
                    "Total Aggregated Qty": row.totalQty,
                    ...depotCols
                }
            })
            const csv = Papa.unparse(rows)
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
            const url = URL.createObjectURL(blob)
            const link = document.createElement("a")
            link.href = url
            link.setAttribute("download", `multi_depot_distribution_matrix_${new Date().toISOString().split("T")[0]}.csv`)
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
            toast.success("Multi-depot matrix exported successfully")
        } catch (err) {
            console.error("Matrix export error:", err)
            toast.error("Failed to export matrix CSV")
        }
    }

    const filteredValuationItems = reportsData.valuationReport.filter(item => {
        const matchesQuery = reportsSearchQuery === "" || 
            item.productName.toLowerCase().includes(reportsSearchQuery.toLowerCase()) ||
            (item.sku && item.sku.toLowerCase().includes(reportsSearchQuery.toLowerCase())) ||
            item.category.toLowerCase().includes(reportsSearchQuery.toLowerCase())
        const matchesCategory = reportsCategoryFilter === "all" || item.category === reportsCategoryFilter
        const matchesStatus = reportsStatusFilter === "all" || item.status === reportsStatusFilter
        return matchesQuery && matchesCategory && matchesStatus
    })

    const filteredVelocityItems = reportsData.velocityReport.filter(item => {
        const matchesQuery = reportsSearchQuery === "" || 
            item.productName.toLowerCase().includes(reportsSearchQuery.toLowerCase()) ||
            (item.sku && item.sku.toLowerCase().includes(reportsSearchQuery.toLowerCase())) ||
            item.category.toLowerCase().includes(reportsSearchQuery.toLowerCase())
        const matchesCategory = reportsCategoryFilter === "all" || item.category === reportsCategoryFilter
        return matchesQuery && matchesCategory
    })

    const filteredMatrixRows = reportsData.matrixReport.rows.filter(row => {
        const matchesQuery = reportsSearchQuery === "" || 
            row.productName.toLowerCase().includes(reportsSearchQuery.toLowerCase()) ||
            (row.sku && row.sku.toLowerCase().includes(reportsSearchQuery.toLowerCase())) ||
            row.category.toLowerCase().includes(reportsSearchQuery.toLowerCase())
        const matchesCategory = reportsCategoryFilter === "all" || row.category === reportsCategoryFilter
        return matchesQuery && matchesCategory
    })

    const [isScannerOpen, setIsScannerOpen] = useState(false)
    const [isLabelPrinterOpen, setIsLabelPrinterOpen] = useState(false)
    const [selectedProductsForLabel, setSelectedProductsForLabel] = useState<InventoryProduct[]>([])
    const [barcodeTabFormat, setBarcodeTabFormat] = useState<"CODE128" | "QR">("CODE128")

    // Filter states
    const [searchQuery, setSearchQuery] = useState("")
    const [warehouseFilter, setWarehouseFilter] = useState<string>("all")
    const [statusFilter, setStatusFilter] = useState<string>("all")

    // Modals
    const [isAdjustOpen, setIsAdjustOpen] = useState(false)
    const [isTransferOpen, setIsTransferOpen] = useState(false)
    const [, setSelectedProductForAdjust] = useState<InventoryProduct | null>(null)

    // Form states: Adjust Stock
    const [adjustProductId, setAdjustProductId] = useState<string>("")
    const [adjustWarehouseId, setAdjustWarehouseId] = useState<string>("")
    const [adjustType, setAdjustType] = useState<StockMovementType>("IN")
    const [adjustQty, setAdjustQty] = useState<string>("")
    const [adjustReason, setAdjustReason] = useState<string>("")
    const [adjustReference, setAdjustReference] = useState<string>("")
    const [isSubmittingAdjust, setIsSubmittingAdjust] = useState(false)

    // Form states: Transfer Stock
    const [transferProductId, setTransferProductId] = useState<string>("")
    const [transferFromWarehouseId, setTransferFromWarehouseId] = useState<string>("")
    const [transferToWarehouseId, setTransferToWarehouseId] = useState<string>("")
    const [transferQty, setTransferQty] = useState<string>("")
    const [transferReason, setTransferReason] = useState<string>("")
    const [transferReference, setTransferReference] = useState<string>("")
    const [isSubmittingTransfer, setIsSubmittingTransfer] = useState(false)

    // Derived filtered products
    const filteredProducts = initialData.products.filter(p => {
        const matchesSearch = 
            p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (p.sku?.toLowerCase() || "").includes(searchQuery.toLowerCase()) ||
            (p.barcode?.toLowerCase() || "").includes(searchQuery.toLowerCase()) ||
            (p.category?.toLowerCase() || "").includes(searchQuery.toLowerCase()) ||
            (p.brand?.toLowerCase() || "").includes(searchQuery.toLowerCase())

        const matchesStatus = 
            statusFilter === "all" || p.status === statusFilter

        const matchesWarehouse = 
            warehouseFilter === "all" || 
            p.warehouseBreakdown.some(wb => wb.warehouseId === warehouseFilter && wb.quantity > 0)

        return matchesSearch && matchesStatus && matchesWarehouse
    })

    // Low stock items
    const lowStockProducts = initialData.products.filter(p => p.status === "LOW_STOCK" || p.status === "OUT_OF_STOCK")

    // Open Adjust modal for a specific product
    const openAdjustForProduct = (product: InventoryProduct, defaultWarehouseId?: string) => {
        setSelectedProductForAdjust(product)
        setAdjustProductId(product.id)
        setAdjustWarehouseId(defaultWarehouseId || initialData.warehouses[0]?.id || "")
        setAdjustType("IN")
        setAdjustQty("")
        setAdjustReason("")
        setAdjustReference("")
        setIsAdjustOpen(true)
    }

    // Open Transfer modal for a specific product
    const openTransferForProduct = (product: InventoryProduct) => {
        setTransferProductId(product.id)
        const primaryWh = product.warehouseBreakdown.find(wb => wb.quantity > 0)?.warehouseId || initialData.warehouses[0]?.id || ""
        setTransferFromWarehouseId(primaryWh)
        const otherWh = initialData.warehouses.find(w => w.id !== primaryWh)?.id || ""
        setTransferToWarehouseId(otherWh)
        setTransferQty("")
        setTransferReason("")
        setTransferReference("")
        setIsTransferOpen(true)
    }

    // Handle Stock Adjustment Submit
    const handleAdjustSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        const qtyNum = parseFloat(adjustQty)
        if (isNaN(qtyNum) || qtyNum <= 0) {
            toast.error("Please enter a valid quantity greater than 0")
            return
        }
        if (!adjustProductId || !adjustWarehouseId) {
            toast.error("Please select a product and warehouse")
            return
        }

        setIsSubmittingAdjust(true)
        try {
            const res = unwrap(await adjustStock({
                productId: adjustProductId,
                warehouseId: adjustWarehouseId,
                type: adjustType,
                quantity: qtyNum,
                reason: adjustReason,
                referenceNo: adjustReference
            }))

            if (res.success) {
                toast.success(`Stock successfully updated! New balance: ${res.newWarehouseQty} units`)
                setIsAdjustOpen(false)
                startTransition(() => {
                    router.refresh()
                })
            }
        } catch (err) {
            toast.error(errorMessage(err) || "Failed to adjust stock")
        } finally {
            setIsSubmittingAdjust(false)
        }
    }

    // Handle Stock Transfer Submit
    const handleTransferSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        const qtyNum = parseFloat(transferQty)
        if (isNaN(qtyNum) || qtyNum <= 0) {
            toast.error("Please enter a valid transfer quantity")
            return
        }
        if (!transferProductId || !transferFromWarehouseId || !transferToWarehouseId) {
            toast.error("Please select product, origin warehouse, and target warehouse")
            return
        }
        if (transferFromWarehouseId === transferToWarehouseId) {
            toast.error("Source and destination warehouses cannot be the same")
            return
        }

        setIsSubmittingTransfer(true)
        try {
            const res = unwrap(await transferStock({
                productId: transferProductId,
                fromWarehouseId: transferFromWarehouseId,
                toWarehouseId: transferToWarehouseId,
                quantity: qtyNum,
                reason: transferReason,
                referenceNo: transferReference
            }))

            if (res.success) {
                toast.success(`Transferred ${qtyNum} units`)
                setIsTransferOpen(false)
                startTransition(() => {
                    router.refresh()
                })
            }
        } catch (err) {
            toast.error(errorMessage(err) || "Failed to transfer stock")
        } finally {
            setIsSubmittingTransfer(false)
        }
    }


    // Helper for selected product in adjust modal
    const activeAdjustProduct = initialData.products.find(p => p.id === adjustProductId)
    initialData.warehouses.find(w => w.id === adjustWarehouseId);
    const currentWarehouseStock = activeAdjustProduct?.warehouseBreakdown.find(wb => wb.warehouseId === adjustWarehouseId)?.quantity || 0

    // Preview calculations for adjust dialog
    const previewNewQty = () => {
        const qtyNum = parseFloat(adjustQty) || 0
        if (adjustType === "IN" || adjustType === "RETURN") {
            return currentWarehouseStock + qtyNum
        } else if (adjustType === "OUT" || adjustType === "DAMAGE") {
            return Math.max(0, currentWarehouseStock - qtyNum)
        } else if (adjustType === "ADJUSTMENT") {
            return qtyNum
        }
        return currentWarehouseStock
    }

    return (
        <div className="space-y-6">
            {/* Top Header & Operational Actions */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">Inventory & warehouses</h1>
                    <p className="text-muted-foreground mt-1 text-sm">
                        Stock per warehouse, adjustments, transfers and reorder points
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button 
                        variant="outline" 
                        size="sm" 
                        className="gap-2 font-semibold"
                        onClick={() => setIsScannerOpen(true)}
                    >
                        <ScanLine className="h-4 w-4" />
                        Scan barcode
                    </Button>
                    <Button 
                        variant="outline" 
                        size="sm" 
                        className="gap-2 font-semibold"
                        onClick={() => {
                            setSelectedProductsForLabel(initialData.products)
                            setIsLabelPrinterOpen(true)
                        }}
                    >
                        <Printer className="h-4 w-4" />
                        Print labels
                    </Button>
                    <Button 
                        variant="outline" 
                        size="sm" 
                        className="gap-2"
                        onClick={() => {
                            if (initialData.products.length === 0) {
                                toast.error("No products available to adjust. Please add products first.")
                                return
                            }
                            openAdjustForProduct(initialData.products[0])
                        }}
                    >
                        <ArrowUpDown className="h-4 w-4" />
                        Adjust stock
                    </Button>
                    <Button 
                        variant="outline" 
                        size="sm" 
                        className="gap-2"
                        disabled={initialData.warehouses.length < 2 || initialData.products.length === 0}
                        onClick={() => {
                            if (initialData.products.length === 0) return
                            openTransferForProduct(initialData.products[0])
                        }}
                    >
                        <MoveRight className="h-4 w-4" />
                        Transfer stock
                    </Button>
                    <RequireRole min="MANAGER"><Button size="sm" className="gap-2" asChild>
                        <Link href="/inventory/warehouses/new">
                            <Plus className="h-4 w-4" />
                            New warehouse
                        </Link>
                    </Button></RequireRole>
                </div>
            </div>

            {/* Low Stock Warning Callout */}
            {initialData.telemetry.lowStockItemsCount > 0 && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-900 dark:text-amber-200">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-amber-500/20 rounded-lg">
                            <AlertTriangle className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <div>
                            <p className="text-sm font-semibold">
                                {initialData.telemetry.lowStockItemsCount} {initialData.telemetry.lowStockItemsCount === 1 ? "item requires" : "items require"} reordering
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Stock levels have fallen below configured minimum reorder thresholds.
                            </p>
                        </div>
                    </div>
                    <Button 
                        variant="outline" 
                        size="sm" 
                        className="border-amber-500/40 hover:bg-amber-500/20 text-xs shrink-0"
                        onClick={() => setActiveTab("alerts")}
                    >
                        Review reorder alerts
                    </Button>
                </div>
            )}

            {/* Telemetry 4-Column KPI Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Total valuation</CardTitle>
                        <Package className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-semibold tracking-tight">
                            {formatMoney(initialData.telemetry.totalValuation)}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                            <TrendingUp className="h-3 w-3 text-muted-foreground" />
                            Across {initialData.telemetry.totalProductsCount} catalog products
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Total stock units</CardTitle>
                        <Boxes className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-semibold tracking-tight">
                            {initialData.telemetry.totalUnits.toLocaleString()}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                            <Layers className="h-3 w-3 text-muted-foreground" />
                            Physical units in storage
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Active warehouses</CardTitle>
                        <WarehouseIcon className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-semibold tracking-tight">
                            {initialData.telemetry.activeWarehousesCount}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                            <Building2 className="h-3 w-3 text-muted-foreground" />
                            Primary: {initialData.warehouses.find(w => w.isDefault)?.name ?? "not set"}
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Low / out of stock</CardTitle>
                        <AlertCircle className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-semibold tracking-tight flex items-baseline gap-2">
                            <span>{initialData.telemetry.lowStockItemsCount}</span>
                            {initialData.telemetry.outOfStockCount > 0 && (
                                <span className="text-xs font-normal text-rose-700 dark:text-rose-400">
                                    ({initialData.telemetry.outOfStockCount} zero stock)
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                            <AlertTriangle className="h-3 w-3 text-muted-foreground" />
                            Requiring purchase restocking
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* Navigation Tabs & Main Views */}
            <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as typeof activeTab)} className="space-y-4">
                <TabsList className="w-full max-w-5xl">
                    <TabsTrigger value="stocks" className="gap-2">
                        <Package className="h-4 w-4" />
                        Stock levels
                        <Badge variant="secondary" className="ml-1 text-xs px-1.5 py-0">
                            {initialData.products.length}
                        </Badge>
                    </TabsTrigger>
                    {PARKED_MODULES_ENABLED && (
                        <TabsTrigger value="batch-serial" className="gap-2">
                            <QrIcon className="h-4 w-4 text-muted-foreground" />
                            Batch &amp; serial
                            <Badge variant="secondary" className="ml-1 text-xs px-1.5 py-0">
                                {batchSerialData.telemetry.totalBatches}
                            </Badge>
                        </TabsTrigger>
                    )}
                    <TabsTrigger value="barcodes" className="gap-2">
                        <BarcodeIcon className="h-4 w-4 text-muted-foreground" />
                        Barcodes &amp; labels
                    </TabsTrigger>
                    <TabsTrigger value="warehouses" className="gap-2">
                        <WarehouseIcon className="h-4 w-4" />
                        Warehouses
                        <Badge variant="secondary" className="ml-1 text-xs px-1.5 py-0">
                            {initialData.warehouses.length}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="movements" className="gap-2">
                        <History className="h-4 w-4" />
                        Movements
                        <Badge variant="secondary" className="ml-1 text-xs px-1.5 py-0">
                            {initialData.recentMovements.length}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="alerts" className="gap-2">
                        <AlertTriangle className="h-4 w-4" />
                        Alerts
                        {lowStockProducts.length > 0 && (
                            <Badge variant="destructive" className="ml-1 text-xs px-1.5 py-0">
                                {lowStockProducts.length}
                            </Badge>
                        )}
                    </TabsTrigger>
                    <TabsTrigger value="reports" className="gap-2">
                        <BarChart3 className="h-4 w-4 text-muted-foreground" />
                        Reports studio
                    </TabsTrigger>
                </TabsList>

                {/* TAB 1: Stock Levels Table */}
                <TabsContent value="stocks" className="space-y-4">
                    {/* Filters & Search */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-card p-4 rounded-xl border">
                        <div className="relative flex-1 max-w-sm">
                            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Search by item, SKU, category, brand..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-9"
                            />
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="flex items-center gap-2">
                                <Label className="text-xs text-muted-foreground shrink-0">Warehouse:</Label>
                                <Select value={warehouseFilter} onValueChange={setWarehouseFilter}>
                                    <SelectTrigger aria-label="Warehouse" className="w-[180px] h-9 text-xs">
                                        <SelectValue placeholder="All warehouses" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All locations</SelectItem>
                                        {initialData.warehouses.map(w => (
                                            <SelectItem key={w.id} value={w.id}>{w.name} ({w.code})</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex items-center gap-2">
                                <Label className="text-xs text-muted-foreground shrink-0">Status:</Label>
                                <Select value={statusFilter} onValueChange={setStatusFilter}>
                                    <SelectTrigger aria-label="Status" className="w-[140px] h-9 text-xs">
                                        <SelectValue placeholder="All status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All statuses</SelectItem>
                                        <SelectItem value="IN_STOCK">In stock</SelectItem>
                                        <SelectItem value="LOW_STOCK">Low stock</SelectItem>
                                        <SelectItem value="OUT_OF_STOCK">Out of stock</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {(searchQuery || warehouseFilter !== "all" || statusFilter !== "all") && (
                                <Button 
                                    variant="ghost" 
                                    size="sm" 
                                    className="text-xs"
                                    onClick={() => {
                                        setSearchQuery("")
                                        setWarehouseFilter("all")
                                        setStatusFilter("all")
                                    }}
                                >
                                    Reset filters
                                </Button>
                            )}
                        </div>
                    </div>

                    {/* Stock Products Table */}
                    <Card>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Product / item</TableHead>
                                    <TableHead>SKU & category</TableHead>
                                    <TableHead>Barcode</TableHead>
                                    <TableHead>Depot allocation</TableHead>
                                    <TableHead className="text-right">Total units</TableHead>
                                    <TableHead className="text-right">Unit price</TableHead>
                                    <TableHead className="text-right">Valuation</TableHead>
                                    <TableHead className="text-center">Status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredProducts.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                                            <Boxes className="h-10 w-10 mx-auto mb-3 opacity-30" />
                                            <p className="font-medium">No items matched your inventory filters.</p>
                                            <p className="text-xs mt-1">Try clearing your search query or add items in the Sales Products catalog.</p>
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    filteredProducts.map(product => (
                                        <TableRow key={product.id}>
                                            <TableCell>
                                                <div className="font-semibold text-sm">{product.name}</div>
                                                {product.brand && (
                                                    <div className="text-xs text-muted-foreground">Brand: {product.brand}</div>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <div className="font-mono text-xs">{product.sku || "—"}</div>
                                                <div className="text-xs text-muted-foreground">{product.category || "General"}</div>
                                            </TableCell>
                                            <TableCell>
                                                {product.barcode || product.sku ? (
                                                    <div className="flex items-center gap-1">
                                                        <BarcodeDisplay 
                                                            value={product.barcode || product.sku || ""} 
                                                            format="CODE128" 
                                                            width={90} 
                                                            height={24}
                                                            showValue={true}
                                                            allowCopy={true}
                                                            allowZoom={true}
                                                            className="p-0.5"
                                                        />
                                                    </div>
                                                ) : (
                                                    <span className="text-xs text-muted-foreground">No barcode</span>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <div className="space-y-1">
                                                    {product.warehouseBreakdown.length > 0 ? (
                                                        product.warehouseBreakdown.map(wb => (
                                                            <div key={wb.warehouseId} className="flex items-center justify-between text-xs gap-3">
                                                                <span className="text-muted-foreground truncate max-w-[120px]">{wb.warehouseName}:</span>
                                                                <span className="tabular-nums font-medium">{wb.quantity} {product.unit}</span>
                                                            </div>
                                                        ))
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">Unallocated</span>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="font-semibold text-sm">{product.stockQty.toLocaleString()}</div>
                                                <div className="text-xs text-muted-foreground">Reorder at: {product.reorderPoint}</div>
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums text-xs">
                                                {formatMoney(product.unitPrice)}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums text-xs font-semibold">
                                                {formatMoney(product.totalValue)}
                                            </TableCell>
                                            <TableCell className="text-center">
                                                {product.status === "IN_STOCK" && (
                                                    <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 text-xs">
                                                        In stock
                                                    </Badge>
                                                )}
                                                {product.status === "LOW_STOCK" && (
                                                    <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20 text-xs">
                                                        Low stock
                                                    </Badge>
                                                )}
                                                {product.status === "OUT_OF_STOCK" && (
                                                    <Badge variant="outline" className="bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20 text-xs">
                                                        Out of stock
                                                    </Badge>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Button 
                                                        variant="ghost" 
                                                        size="sm" 
                                                        className="h-8 text-xs gap-1 text-muted-foreground hover:text-foreground"
                                                        title="Print barcode label"
                                                        onClick={() => {
                                                            setSelectedProductsForLabel([product])
                                                            setIsLabelPrinterOpen(true)
                                                        }}
                                                    >
                                                        <Printer className="h-3.5 w-3.5" />
                                                        <span className="sr-only sm:not-sr-only">Label</span>
                                                    </Button>
                                                    <Button 
                                                        variant="ghost" 
                                                        size="sm" 
                                                        className="h-8 text-xs gap-1"
                                                        onClick={() => openAdjustForProduct(product)}
                                                    >
                                                        <ArrowUpDown className="h-3.5 w-3.5" />
                                                        Adjust
                                                    </Button>
                                                    {initialData.warehouses.length > 1 && (
                                                        <Button 
                                                            variant="ghost" 
                                                            size="sm" 
                                                            className="h-8 text-xs gap-1"
                                                            onClick={() => openTransferForProduct(product)}
                                                        >
                                                            <MoveRight className="h-3.5 w-3.5" />
                                                            Transfer
                                                        </Button>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </Card>
                </TabsContent>

                {/* TAB 2: Warehouses Grid */}
                <TabsContent value="warehouses" className="space-y-4">
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {initialData.warehouses.map(warehouse => (
                            <Card key={warehouse.id} className="relative overflow-hidden">
                                <CardHeader className="pb-3">
                                    <div className="flex items-start justify-between">
                                        <div className="space-y-1">
                                            <div className="flex items-center gap-2">
                                                <CardTitle className="text-base font-semibold">{warehouse.name}</CardTitle>
                                                {warehouse.isDefault && (
                                                    <Badge variant="secondary" className="text-xs">
                                                        Primary hub
                                                    </Badge>
                                                )}
                                            </div>
                                            <CardDescription className="font-mono text-xs font-semibold text-primary">
                                                {warehouse.code}
                                            </CardDescription>
                                        </div>
                                        <RequireRole min="MANAGER"><Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                                            <Link href={`/inventory/warehouses/${warehouse.id}/edit`} aria-label={`Edit ${warehouse.name}`}>
                                                <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                                            </Link>
                                        </Button></RequireRole>
                                    </div>
                                </CardHeader>
                                <CardContent className="space-y-3 text-xs">
                                    <div className="space-y-1.5 text-muted-foreground">
                                        <div className="flex items-center gap-2">
                                            <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                            <span>
                                                {[warehouse.address, warehouse.city, warehouse.state, warehouse.country]
                                                    .filter(Boolean)
                                                    .join(", ") || "No address recorded"}
                                            </span>
                                        </div>
                                        {warehouse.contactName && (
                                            <div className="flex items-center gap-2">
                                                <User className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                                <span>Manager: {warehouse.contactName}</span>
                                            </div>
                                        )}
                                        {warehouse.contactPhone && (
                                            <div className="flex items-center gap-2">
                                                <Phone className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                                <span>{warehouse.contactPhone}</span>
                                            </div>
                                        )}
                                    </div>

                                    <div className="pt-3 border-t grid grid-cols-2 gap-2 text-center">
                                        <div className="bg-muted/40 p-2 rounded-lg">
                                            <div className="text-xs text-muted-foreground">SKUs stored</div>
                                            <div className="text-base font-semibold mt-0.5">{warehouse.itemCount}</div>
                                        </div>
                                        <div className="bg-muted/40 p-2 rounded-lg">
                                            <div className="text-xs text-muted-foreground">Total units</div>
                                            <div className="text-base font-semibold mt-0.5">{warehouse.totalUnits.toLocaleString()}</div>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </TabsContent>

                {/* TAB 3: Movement Ledger & Audit History */}
                <TabsContent value="movements" className="space-y-4">
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base font-semibold">Inventory transaction ledger</CardTitle>
                            <CardDescription className="text-xs">
                                Immutable audit trail recording all stock receipts, shipments, manual adjustments, and inter-depot movements.
                            </CardDescription>
                        </CardHeader>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Timestamp</TableHead>
                                    <TableHead>Product / SKU</TableHead>
                                    <TableHead className="text-center">Type</TableHead>
                                    <TableHead>Facility movement</TableHead>
                                    <TableHead className="text-right">Qty delta</TableHead>
                                    <TableHead className="text-right">New balance</TableHead>
                                    <TableHead>Reason & ref</TableHead>
                                    <TableHead>Executed by</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {initialData.recentMovements.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                                            <History className="h-10 w-10 mx-auto mb-3 opacity-30" />
                                            <p className="font-medium">No inventory movements recorded yet.</p>
                                            <p className="text-xs mt-1">Actions such as receiving stock, physical inventory counts, and dispatching will be logged here.</p>
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    initialData.recentMovements.map(m => (
                                        <TableRow key={m.id}>
                                            <TableCell className="text-xs text-muted-foreground font-mono">
                                                {format(new Date(m.createdAt), "dd MMM yyyy, HH:mm")}
                                            </TableCell>
                                            <TableCell>
                                                <div className="font-semibold text-xs">{m.productName}</div>
                                                {m.productSku && (
                                                    <div className="font-mono text-xs text-muted-foreground">{m.productSku}</div>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-center">
                                                {m.type === "IN" && (
                                                    <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 text-xs">
                                                        STOCK IN
                                                    </Badge>
                                                )}
                                                {m.type === "OUT" && (
                                                    <Badge className="bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20 text-xs">
                                                        STOCK OUT
                                                    </Badge>
                                                )}
                                                {m.type === "ADJUSTMENT" && (
                                                    <Badge variant="secondary" className="text-xs">
                                                        CORRECTION
                                                    </Badge>
                                                )}
                                                {m.type === "TRANSFER" && (
                                                    <Badge variant="secondary" className="text-xs">
                                                        TRANSFER
                                                    </Badge>
                                                )}
                                                {m.type === "DAMAGE" && (
                                                    <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20 text-xs">
                                                        WRITE-OFF
                                                    </Badge>
                                                )}
                                                {m.type === "RETURN" && (
                                                    <Badge variant="secondary" className="text-xs">
                                                        RETURN
                                                    </Badge>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-xs">
                                                {m.type === "TRANSFER" ? (
                                                    <div className="flex items-center gap-1.5">
                                                        <span>{m.warehouseName}</span>
                                                        <MoveRight className="h-3 w-3 text-muted-foreground" />
                                                        <span className="font-medium text-primary">{m.toWarehouseName}</span>
                                                    </div>
                                                ) : (
                                                    <span>{m.warehouseName}</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums text-xs font-semibold">
                                                {(m.type === "IN" || m.type === "RETURN") && (
                                                    <span className="text-emerald-700 dark:text-emerald-400">+{m.quantity}</span>
                                                )}
                                                {(m.type === "OUT" || m.type === "DAMAGE") && (
                                                    <span className="text-rose-700 dark:text-rose-400">-{m.quantity}</span>
                                                )}
                                                {m.type === "ADJUSTMENT" && (
                                                    <span className="">{m.newQty >= m.previousQty ? `+${m.quantity}` : `-${m.quantity}`}</span>
                                                )}
                                                {m.type === "TRANSFER" && (
                                                    <span className="">{m.quantity}</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums text-xs">
                                                {m.newQty}
                                            </TableCell>
                                            <TableCell className="text-xs max-w-[180px] truncate">
                                                {m.reason || "—"}
                                                {m.referenceNo && (
                                                    <span className="block text-xs text-muted-foreground font-mono">Ref: {m.referenceNo}</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-xs text-muted-foreground">
                                                {m.performedBy || "Super Admin"}
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </Card>
                </TabsContent>

                {/* TAB 4: Reorder Alerts */}
                <TabsContent value="alerts" className="space-y-4">
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base font-semibold">Low stock & procurement alerts</CardTitle>
                            <CardDescription className="text-xs">
                                Items operating below recommended safety stock levels. Review suggested replenishment quantities.
                            </CardDescription>
                        </CardHeader>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Product / item</TableHead>
                                    <TableHead>SKU</TableHead>
                                    <TableHead className="text-right">Current stock</TableHead>
                                    <TableHead className="text-right">Reorder point</TableHead>
                                    <TableHead className="text-right">Deficit units</TableHead>
                                    <TableHead className="text-right">Unit price</TableHead>
                                    <TableHead className="text-right">Est. restock cost</TableHead>
                                    <TableHead className="text-right">Action</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {lowStockProducts.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                                            <CheckCircle2 className="h-10 w-10 mx-auto mb-3 text-muted-foreground opacity-80" />
                                            <p className="font-medium text-foreground">All inventory levels healthy!</p>
                                            <p className="text-xs mt-1">No products are currently at or below their reorder thresholds.</p>
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    lowStockProducts.map(p => {
                                        const deficit = Math.max(0, p.reorderPoint - p.stockQty)
                                        const estCost = deficit * p.unitPrice

                                        return (
                                            <TableRow key={p.id}>
                                                <TableCell>
                                                    <div className="font-semibold text-sm">{p.name}</div>
                                                    <div className="text-xs text-muted-foreground">{p.category || "General"}</div>
                                                </TableCell>
                                                <TableCell className="font-mono text-xs">{p.sku || "—"}</TableCell>
                                                <TableCell className="text-right">
                                                    <span className="font-semibold text-sm text-rose-700 dark:text-rose-400">{p.stockQty} {p.unit}</span>
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs">
                                                    {p.reorderPoint} {p.unit}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs font-semibold text-amber-700 dark:text-amber-400">
                                                    +{deficit} {p.unit}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs">
                                                    {formatMoney(p.unitPrice)}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs font-semibold">
                                                    {formatMoney(estCost)}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <Button 
                                                        size="sm" 
                                                        className="h-8 text-xs gap-1.5"
                                                        onClick={() => openAdjustForProduct(p)}
                                                    >
                                                        <Plus className="h-3.5 w-3.5" />
                                                        Receive stock
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })
                                )}
                            </TableBody>
                        </Table>
                    </Card>
                </TabsContent>

                {/* TAB 5: Barcodes & Labels Studio */}
                <TabsContent value="barcodes" className="space-y-4">
                    {/* Launch Cards Banner */}
                    <div className="grid gap-4 md:grid-cols-3">
                        <Card>
                            <CardHeader className="pb-3">
                                <div className="flex items-center justify-between">
                                    <CardTitle className="text-base font-semibold flex items-center gap-2">
                                        <ScanLine className="h-5 w-5 text-muted-foreground" />
                                        Barcode scanner desk
                                    </CardTitle>
                                    <Badge variant="outline" className="text-xs">
                                        Live
                                    </Badge>
                                </div>
                                <CardDescription className="text-xs">
                                    Scan with your device camera or plug in any high-speed USB/Bluetooth barcode gun.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Button 
                                    className="w-full gap-2 shadow-sm"
                                    onClick={() => setIsScannerOpen(true)}
                                >
                                    <ScanLine className="h-4 w-4" />
                                    Launch scanner desk
                                </Button>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="pb-3">
                                <div className="flex items-center justify-between">
                                    <CardTitle className="text-base font-semibold flex items-center gap-2">
                                        <Printer className="h-5 w-5 text-muted-foreground" />
                                        Printable label studio
                                    </CardTitle>
                                    <Badge variant="outline" className="text-xs">
                                        A4 & thermal
                                    </Badge>
                                </div>
                                <CardDescription className="text-xs">
                                    Print A4 sticky sheets (24, 30, 40, 65 per sheet) or continuous direct thermal rolls.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Button 
                                    variant="outline" 
                                    className="w-full gap-2 font-semibold"
                                    onClick={() => {
                                        setSelectedProductsForLabel(initialData.products)
                                        setIsLabelPrinterOpen(true)
                                    }}
                                >
                                    <Printer className="h-4 w-4" />
                                    Print All Catalog Labels ({initialData.products.length})
                                </Button>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="pb-3">
                                <div className="flex items-center justify-between">
                                    <CardTitle className="text-base font-semibold flex items-center gap-2">
                                        <BarcodeIcon className="h-5 w-5 text-muted-foreground" />
                                        Catalog coverage
                                    </CardTitle>
                                    <Badge variant="secondary" className="text-xs">
                                        {Math.round((initialData.products.filter(p => !!p.barcode || !!p.sku).length / (initialData.products.length || 1)) * 100)}%
                                    </Badge>
                                </div>
                                <CardDescription className="text-xs">
                                    All products with valid SKU or assigned custom barcode ready for instant scanning.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-2">
                                <div className="flex items-baseline justify-between">
                                    <span className="text-2xl font-semibold">
                                        {initialData.products.filter(p => !!p.barcode || !!p.sku).length}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        of {initialData.products.length} total items
                                    </span>
                                </div>
                                <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                                    <div 
                                        className="bg-emerald-500 h-full rounded-full transition"
                                        style={{ 
                                            width: `${Math.round((initialData.products.filter(p => !!p.barcode || !!p.sku).length / (initialData.products.length || 1)) * 100)}%` 
                                        }}
                                    />
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Filter & Format Selector Bar */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-muted/40 p-3 rounded-lg border">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input 
                                placeholder="Search by item name, SKU, or barcode number..." 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-9 h-9 text-xs bg-background"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="flex items-center bg-background rounded-md border p-0.5 text-xs">
                                <button
                                    type="button"
                                    onClick={() => setBarcodeTabFormat("CODE128")}
                                    className={`flex items-center gap-1.5 px-3 py-1 rounded transition-colors ${
                                        barcodeTabFormat === "CODE128" 
                                            ? "bg-primary text-primary-foreground font-semibold shadow-xs" 
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    <BarcodeIcon className="h-3.5 w-3.5" />
                                    1D Code-128
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setBarcodeTabFormat("QR")}
                                    className={`flex items-center gap-1.5 px-3 py-1 rounded transition-colors ${
                                        barcodeTabFormat === "QR" 
                                            ? "bg-primary text-primary-foreground font-semibold shadow-xs" 
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    <QrIcon className="h-3.5 w-3.5" />
                                    2D QR Code
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Barcodes Directory Table */}
                    <Card>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Product / item</TableHead>
                                    <TableHead>SKU & category</TableHead>
                                    <TableHead>Encoded value</TableHead>
                                    <TableHead>Vector preview</TableHead>
                                    <TableHead className="text-right">Stock on hand</TableHead>
                                    <TableHead className="text-right">Unit price</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredProducts.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                                            <BarcodeIcon className="h-10 w-10 mx-auto mb-3 opacity-30" />
                                            <p className="font-medium">No items matched your search criteria.</p>
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    filteredProducts.map(product => {
                                        const codeValue = product.barcode || product.sku || ""
                                        return (
                                            <TableRow key={product.id}>
                                                <TableCell>
                                                    <div className="font-semibold text-sm">{product.name}</div>
                                                    {product.brand && (
                                                        <div className="text-xs text-muted-foreground">Brand: {product.brand}</div>
                                                    )}
                                                </TableCell>
                                                <TableCell>
                                                    <div className="font-mono text-xs">{product.sku || "—"}</div>
                                                    <div className="text-xs text-muted-foreground">{product.category || "General"}</div>
                                                </TableCell>
                                                <TableCell>
                                                    <div className="font-mono text-xs font-semibold bg-muted/60 px-2 py-1 rounded w-fit">
                                                        {codeValue || "—"}
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    {codeValue ? (
                                                        <BarcodeDisplay 
                                                            value={codeValue}
                                                            format={barcodeTabFormat}
                                                            width={barcodeTabFormat === "QR" ? 64 : 120}
                                                            height={barcodeTabFormat === "QR" ? 64 : 32}
                                                            showValue={barcodeTabFormat === "CODE128"}
                                                            allowCopy={true}
                                                            allowZoom={true}
                                                        />
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">No code assigned</span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right font-semibold text-sm">
                                                    {product.stockQty.toLocaleString()} {product.unit}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs">
                                                    {formatMoney(product.unitPrice)}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        <Button 
                                                            variant="outline" 
                                                            size="sm" 
                                                            className="h-8 text-xs gap-1"
                                                            onClick={() => {
                                                                setSelectedProductsForLabel([product])
                                                                setIsLabelPrinterOpen(true)
                                                            }}
                                                        >
                                                            <Printer className="h-3.5 w-3.5" />
                                                            Print label
                                                        </Button>
                                                        <Button 
                                                            variant="ghost" 
                                                            size="sm" 
                                                            className="h-8 text-xs gap-1"
                                                            onClick={() => setIsScannerOpen(true)}
                                                        >
                                                            <ScanLine className="h-3.5 w-3.5" />
                                                            Scan
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })
                                )}
                            </TableBody>
                        </Table>
                    </Card>
                </TabsContent>

                {/* TAB 6: Inventory Reports & Valuation Studio */}
                <TabsContent value="reports" className="space-y-6">
                    {/* Header Controls Banner */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-card p-5 rounded-2xl border shadow-sm">
                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <h2 className="text-lg font-semibold tracking-tight text-foreground flex items-center gap-2">
                                    <BarChart3 className="h-5 w-5 text-muted-foreground" />
                                    Inventory valuation & analytics studio
                                </h2>
                                <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 text-xs">
                                    Live financial audit
                                </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Detailed asset valuation basis, gross margin yields, multi-depot allocation, and turnover velocity.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            {/* Time-range switcher */}
                            <div className="flex items-center rounded-lg border bg-muted/50 p-1 text-xs">
                                {(["30d", "90d", "365d", "all"] as const).map(range => (
                                    <button
                                        key={range}
                                        type="button"
                                        onClick={() => handleTimeRangeChange(range)}
                                        disabled={isLoadingReports}
                                        className={`px-3 py-1.5 rounded-md font-medium transition ${
                                            reportsTimeRange === range
                                                ? "bg-background text-foreground shadow-xs font-semibold"
                                                : "text-muted-foreground hover:text-foreground"
                                        }`}
                                    >
                                        {range === "30d" ? "30 Days" : range === "90d" ? "90 Days" : range === "365d" ? "1 Year" : "All Time"}
                                    </button>
                                ))}
                            </div>

                            {/* Export CSV actions */}
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-9 gap-1.5 text-xs font-medium"
                                onClick={reportsSubView === "valuation" ? exportValuationCsv : reportsSubView === "velocity" ? exportVelocityCsv : exportMatrixCsv}
                            >
                                <Download className="h-3.5 w-3.5" />
                                Export {reportsSubView === "valuation" ? "Valuation" : reportsSubView === "velocity" ? "Velocity" : "Matrix"} CSV
                            </Button>

                            <Button
                                variant="outline"
                                size="sm"
                                className="h-9 gap-1.5 text-xs font-medium"
                                onClick={() => window.print()}
                            >
                                <Printer className="h-3.5 w-3.5" />
                                Print report
                            </Button>

                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-9 w-9 p-0"
                                onClick={() => handleTimeRangeChange(reportsTimeRange)}
                                disabled={isLoadingReports}
                             aria-label="Refresh">
                                <RefreshCw className={`h-4 w-4 ${isLoadingReports ? "animate-spin text-primary" : "text-muted-foreground"}`} />
                            </Button>
                        </div>
                    </div>

                    {/* 4 KPI Cards */}
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Card className="shadow-sm">
                            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                                <CardTitle className="text-xs font-medium text-muted-foreground">
                                    Asset cost value
                                </CardTitle>
                                <div className="h-8 w-8 rounded-lg flex items-center justify-center">
                                    <Package className="h-4 w-4" />
                                </div>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-semibold tracking-tight">
                                    {formatMoney(reportsData.kpis.totalAssetCostValue)}
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    Total purchase/cost basis across all facilities
                                </p>
                            </CardContent>
                        </Card>

                        <Card className="shadow-sm">
                            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                                <CardTitle className="text-xs font-medium text-muted-foreground">
                                    Retail market value
                                </CardTitle>
                                <div className="h-8 w-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                                    <TrendingUp className="h-4 w-4" />
                                </div>
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-semibold tracking-tight">
                                    {formatMoney(reportsData.kpis.totalRetailValue)}
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    Projected selling value of available on-hand stock
                                </p>
                            </CardContent>
                        </Card>

                        <Card className="shadow-sm">
                            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                                <CardTitle className="text-xs font-medium text-muted-foreground">
                                    Gross margin yield
                                </CardTitle>
                                <div className="h-8 w-8 rounded-lg flex items-center justify-center">
                                    <Percent className="h-4 w-4" />
                                </div>
                            </CardHeader>
                            <CardContent>
                                <div className="flex items-baseline gap-2">
                                    <span className="text-2xl font-semibold tracking-tight">
                                        {formatMoney(reportsData.kpis.potentialGrossProfit)}
                                    </span>
                                    <Badge variant="outline" className="text-xs font-semibold">
                                        {reportsData.kpis.grossMarginPercent}%
                                    </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    Projected gross profit upon full liquidation
                                </p>
                            </CardContent>
                        </Card>

                        <Card className="shadow-sm">
                            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                                <CardTitle className="text-xs font-medium text-muted-foreground">
                                    Tracked sKUs & health
                                </CardTitle>
                                <div className="h-8 w-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-700 dark:text-amber-400">
                                    <Boxes className="h-4 w-4" />
                                </div>
                            </CardHeader>
                            <CardContent>
                                <div className="flex items-baseline gap-2">
                                    <span className="text-2xl font-semibold tracking-tight">
                                        {reportsData.kpis.totalTrackedSKUs} SKUs
                                    </span>
                                    {reportsData.kpis.deficitSKUCount > 0 ? (
                                        <Badge variant="destructive" className="text-xs px-1.5 py-0">
                                            {reportsData.kpis.deficitSKUCount} Deficit
                                        </Badge>
                                    ) : (
                                        <Badge variant="outline" className="text-xs px-1.5 py-0 text-emerald-700 dark:text-emerald-400 border-emerald-200">
                                            100% Healthy
                                        </Badge>
                                    )}
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">
                                    Active catalog items under stock control
                                </p>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Sub-view Navigation & Filters */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3">
                        <div className="flex items-center gap-1 bg-muted p-1 rounded-xl w-fit">
                            <button
                                type="button"
                                onClick={() => setReportsSubView("valuation")}
                                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                                    reportsSubView === "valuation"
                                        ? "bg-background text-foreground shadow-xs font-semibold"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                <CircleDollarSign className="h-3.5 w-3.5 text-muted-foreground" />
                                Stock valuation matrix
                                <Badge variant="secondary" className="text-xs px-1.5 py-0">
                                    {reportsData.valuationReport.length}
                                </Badge>
                            </button>

                            <button
                                type="button"
                                onClick={() => setReportsSubView("velocity")}
                                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                                    reportsSubView === "velocity"
                                        ? "bg-background text-foreground shadow-xs font-semibold"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                <Flame className="h-3.5 w-3.5 text-muted-foreground" />
                                Turnover & velocity analysis
                                <Badge variant="secondary" className="text-xs px-1.5 py-0">
                                    {reportsData.velocityReport.length}
                                </Badge>
                            </button>

                            <button
                                type="button"
                                onClick={() => setReportsSubView("matrix")}
                                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                                    reportsSubView === "matrix"
                                        ? "bg-background text-foreground shadow-xs font-semibold"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                <WarehouseIcon className="h-3.5 w-3.5 text-muted-foreground" />
                                Multi-Depot distribution
                                <Badge variant="secondary" className="text-xs px-1.5 py-0">
                                    {reportsData.matrixReport.warehouses.length} Hubs
                                </Badge>
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative w-48 sm:w-64">
                                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                                <Input
                                    placeholder="Filter report items..."
                                    value={reportsSearchQuery}
                                    onChange={(e) => setReportsSearchQuery(e.target.value)}
                                    className="pl-8 h-8 text-xs"
                                />
                            </div>

                            {reportsSubView === "valuation" && (
                                <Select value={reportsStatusFilter} onValueChange={setReportsStatusFilter}>
                                    <SelectTrigger aria-label="Filter by status" className="h-8 text-xs w-32">
                                        <SelectValue placeholder="All status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All status</SelectItem>
                                        <SelectItem value="IN_STOCK">In stock</SelectItem>
                                        <SelectItem value="LOW_STOCK">Low stock</SelectItem>
                                        <SelectItem value="OUT_OF_STOCK">Out of stock</SelectItem>
                                    </SelectContent>
                                </Select>
                            )}

                            {reportCategories.length > 0 && (
                                <Select value={reportsCategoryFilter} onValueChange={setReportsCategoryFilter}>
                                    <SelectTrigger aria-label="Filter by category" className="h-8 text-xs w-36">
                                        <SelectValue placeholder="All categories" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All categories</SelectItem>
                                        {reportCategories.map(cat => (
                                            <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        </div>
                    </div>

                    {/* SUB-VIEW 1: Stock Valuation Matrix Table */}
                    {reportsSubView === "valuation" && (
                        <Card>
                            <CardHeader className="pb-3 border-b">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <CardTitle className="text-sm font-semibold">Stock valuation breakdown</CardTitle>
                                        <CardDescription className="text-xs">
                                            Asset acquisition cost vs. current catalog selling price and unrealized gross margin per SKU.
                                        </CardDescription>
                                    </div>
                                    <Badge variant="outline" className="text-xs">
                                        Showing {filteredValuationItems.length} of {reportsData.valuationReport.length} items
                                    </Badge>
                                </div>
                            </CardHeader>
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-muted/40">
                                        <TableHead className="w-[240px]">Product / item</TableHead>
                                        <TableHead>SKU / barcode</TableHead>
                                        <TableHead className="text-right">On hand stock</TableHead>
                                        <TableHead className="text-right">Cost price</TableHead>
                                        <TableHead className="text-right">Total cost basis</TableHead>
                                        <TableHead className="text-right">Selling price</TableHead>
                                        <TableHead className="text-right">Total retail value</TableHead>
                                        <TableHead className="text-right">Potential margin</TableHead>
                                        <TableHead className="text-center">Status</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredValuationItems.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                                                <Package className="h-8 w-8 mx-auto mb-2 opacity-40" />
                                                <p className="font-medium text-sm">No valuation records found</p>
                                                <p className="text-xs">Adjust your search or filter settings.</p>
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        filteredValuationItems.map(item => (
                                            <TableRow key={item.productId} className="hover:bg-muted/30">
                                                <TableCell>
                                                    <div className="font-semibold text-sm">{item.productName}</div>
                                                    <div className="text-xs text-muted-foreground">{item.category}</div>
                                                </TableCell>
                                                <TableCell className="font-mono text-xs">
                                                    <div>{item.sku || "—"}</div>
                                                    {item.barcode && <div className="text-xs text-muted-foreground">{item.barcode}</div>}
                                                </TableCell>
                                                <TableCell className="text-right font-medium">
                                                    {item.stockQty.toLocaleString()} {item.unit}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                                                    {formatMoney(item.costPrice)}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs font-semibold">
                                                    {formatMoney(item.totalCostValue)}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                                                    {formatMoney(item.sellingPrice)}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                                    {formatMoney(item.totalRetailValue)}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs">
                                                    <div className="font-semibold">
                                                        {formatMoney(item.potentialMarginAmount)}
                                                    </div>
                                                    <div className="text-xs text-muted-foreground">
                                                        {item.potentialMarginPercent}%
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-center">
                                                    <Badge
                                                        variant={item.status === "IN_STOCK" ? "outline" : item.status === "LOW_STOCK" ? "secondary" : "destructive"}
                                                        className={`text-xs ${
                                                            item.status === "IN_STOCK"
                                                                ? "border-emerald-200 text-emerald-700 dark:border-emerald-800 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40"
                                                                : item.status === "LOW_STOCK"
                                                                ? "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                                                : ""
                                                        }`}
                                                    >
                                                        {item.status === "IN_STOCK" ? "In Stock" : item.status === "LOW_STOCK" ? "Low Stock" : "Out of Stock"}
                                                    </Badge>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </Card>
                    )}

                    {/* SUB-VIEW 2: Turnover & Velocity Analysis Table */}
                    {reportsSubView === "velocity" && (
                        <Card>
                            <CardHeader className="pb-3 border-b">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <CardTitle className="text-sm font-semibold">Stock turnover & movement velocity</CardTitle>
                                        <CardDescription className="text-xs">
                                            Aggregated inflow vs outflow velocity during the selected time period ({reportsTimeRange === "30d" ? "last 30 days" : reportsTimeRange === "90d" ? "last 90 days" : reportsTimeRange === "365d" ? "last 365 days" : "all-time"}).
                                        </CardDescription>
                                    </div>
                                    <Badge variant="outline" className="text-xs">
                                        Showing {filteredVelocityItems.length} items
                                    </Badge>
                                </div>
                            </CardHeader>
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-muted/40">
                                        <TableHead className="w-[260px]">Product / item</TableHead>
                                        <TableHead>SKU</TableHead>
                                        <TableHead className="text-right">Current stock</TableHead>
                                        <TableHead className="text-right text-emerald-700 dark:text-emerald-400">Total Inflow (+)</TableHead>
                                        <TableHead className="text-right text-rose-700 dark:text-rose-400">Total Outflow (-)</TableHead>
                                        <TableHead className="text-right">Net change</TableHead>
                                        <TableHead className="text-right">Log count</TableHead>
                                        <TableHead className="text-center">Turnover velocity</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredVelocityItems.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                                                <History className="h-8 w-8 mx-auto mb-2 opacity-40" />
                                                <p className="font-medium text-sm">No velocity movement records</p>
                                                <p className="text-xs">Select a wider time window or adjust filters.</p>
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        filteredVelocityItems.map(item => (
                                            <TableRow key={item.productId} className="hover:bg-muted/30">
                                                <TableCell>
                                                    <div className="font-semibold text-sm">{item.productName}</div>
                                                    <div className="text-xs text-muted-foreground">{item.category}</div>
                                                </TableCell>
                                                <TableCell className="font-mono text-xs">{item.sku || "—"}</TableCell>
                                                <TableCell className="text-right font-medium">{item.currentStock}</TableCell>
                                                <TableCell className="text-right tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                                    +{item.totalInflow}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs font-semibold text-rose-700 dark:text-rose-400">
                                                    -{item.totalOutflow}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs font-semibold">
                                                    <span className={item.netChange > 0 ? "text-emerald-700 dark:text-emerald-400" : item.netChange < 0 ? "text-rose-700 dark:text-rose-400" : "text-muted-foreground"}>
                                                        {item.netChange > 0 ? `+${item.netChange}` : item.netChange}
                                                    </span>
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                                                    {item.movementCount}
                                                </TableCell>
                                                <TableCell className="text-center">
                                                    {item.turnoverVelocity === "FAST_MOVING" && (
                                                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1 text-xs">
                                                            <Flame className="h-3 w-3 text-muted-foreground fill-emerald-600" />
                                                            Fast moving
                                                        </Badge>
                                                    )}
                                                    {item.turnoverVelocity === "MODERATE" && (
                                                        <Badge variant="secondary" className="gap-1 text-xs">
                                                            <TrendingUp className="h-3 w-3 text-muted-foreground" />
                                                            Moderate
                                                        </Badge>
                                                    )}
                                                    {item.turnoverVelocity === "SLOW_MOVING" && (
                                                        <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 text-xs">
                                                            Slow moving
                                                        </Badge>
                                                    )}
                                                    {item.turnoverVelocity === "DEAD_STOCK" && (
                                                        <Badge variant="outline" className="text-muted-foreground border-muted-foreground/30 text-xs">
                                                            Dead Stock (0 Moves)
                                                        </Badge>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </Card>
                    )}

                    {/* SUB-VIEW 3: Multi-Depot Distribution Matrix Table */}
                    {reportsSubView === "matrix" && (
                        <Card>
                            <CardHeader className="pb-3 border-b">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <CardTitle className="text-sm font-semibold">Multi-Depot inventory distribution matrix</CardTitle>
                                        <CardDescription className="text-xs">
                                            Side-by-side stock allocation across all registered company warehouses and facilities.
                                        </CardDescription>
                                    </div>
                                    <Badge variant="outline" className="text-xs">
                                        {reportsData.matrixReport.warehouses.length} Warehouses Listed
                                    </Badge>
                                </div>
                            </CardHeader>
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-muted/40">
                                            <TableHead className="w-[240px] sticky left-0 bg-background z-10">Product / item</TableHead>
                                            <TableHead>SKU</TableHead>
                                            <TableHead className="text-right font-semibold">Total aggregated</TableHead>
                                            {reportsData.matrixReport.warehouses.map(w => (
                                                <TableHead key={w.id} className="text-right min-w-[120px]">
                                                    <div className="font-semibold">{w.name}</div>
                                                    <div className="text-xs text-muted-foreground font-mono">{w.code}</div>
                                                </TableHead>
                                            ))}
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredMatrixRows.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={3 + reportsData.matrixReport.warehouses.length} className="text-center py-12 text-muted-foreground">
                                                    <WarehouseIcon className="h-8 w-8 mx-auto mb-2 opacity-40" />
                                                    <p className="font-medium text-sm">No items in distribution matrix</p>
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            filteredMatrixRows.map(row => (
                                                <TableRow key={row.productId} className="hover:bg-muted/30">
                                                    <TableCell className="sticky left-0 bg-background z-10 font-semibold text-sm">
                                                        <div>{row.productName}</div>
                                                        <div className="text-xs text-muted-foreground font-normal">{row.category}</div>
                                                    </TableCell>
                                                    <TableCell className="font-mono text-xs">{row.sku || "—"}</TableCell>
                                                    <TableCell className="text-right font-semibold text-sm">
                                                        {row.totalQty.toLocaleString()}
                                                    </TableCell>
                                                    {reportsData.matrixReport.warehouses.map(w => {
                                                        const qty = row.depotQuantities[w.id] || 0
                                                        return (
                                                            <TableCell key={w.id} className="text-right tabular-nums text-xs">
                                                                {qty > 0 ? (
                                                                    <span className="font-medium text-foreground">{qty.toLocaleString()}</span>
                                                                ) : (
                                                                    <span className="text-muted-foreground/50">—</span>
                                                                )}
                                                            </TableCell>
                                                        )
                                                    })}
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </Card>
                    )}
                </TabsContent>

                {/* TAB 7: Batch & Serial Number Tracking */}
                {PARKED_MODULES_ENABLED && (
                    <TabsContent value="batch-serial" className="space-y-4">
                        <BatchSerialTab
                            data={batchSerialData}
                            onRefresh={() => {
                                startTransition(() => {
                                    router.refresh()
                                })
                            }}
                        />
                    </TabsContent>
                )}
            </Tabs>

            {/* MODAL 1: Adjust Stock Dialog */}
            <Dialog open={isAdjustOpen} onOpenChange={setIsAdjustOpen}>
                <DialogContent className="sm:max-w-[500px]">
                    <DialogHeader>
                        <DialogTitle>Record stock adjustment</DialogTitle>
                        <DialogDescription className="text-xs">
                            Adjust inventory quantities for purchases, physical count reconciliations, or damaged stock write-offs.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleAdjustSubmit} className="space-y-4 py-2">
                        <div className="space-y-2">
                            <Label className="text-xs font-medium">Product Item *</Label>
                            <Select value={adjustProductId} onValueChange={setAdjustProductId}>
                                <SelectTrigger aria-label="Product item" className="text-xs">
                                    <SelectValue placeholder="Select product" />
                                </SelectTrigger>
                                <SelectContent>
                                    {initialData.products.map(p => (
                                        <SelectItem key={p.id} value={p.id}>
                                            {p.name} {p.sku ? `(${p.sku})` : ""} — Total: {p.stockQty} {p.unit}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-medium">Facility / Warehouse *</Label>
                                <Select value={adjustWarehouseId} onValueChange={setAdjustWarehouseId}>
                                    <SelectTrigger aria-label="Facility / warehouse" className="text-xs">
                                        <SelectValue placeholder="Select warehouse" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {initialData.warehouses.map(w => (
                                            <SelectItem key={w.id} value={w.id}>{w.name} ({w.code})</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label className="text-xs font-medium">Adjustment Type *</Label>
                                <Select value={adjustType} onValueChange={(val) => setAdjustType(val as typeof adjustType)}>
                                    <SelectTrigger aria-label="Adjustment type" className="text-xs">
                                        <SelectValue placeholder="Select type" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="IN">Stock In (Receive / PO)</SelectItem>
                                        <SelectItem value="OUT">Stock Out (Ship / Dispatch)</SelectItem>
                                        <SelectItem value="ADJUSTMENT">Audit Count (Exact Total)</SelectItem>
                                        <SelectItem value="DAMAGE">Damaged / expired write-off</SelectItem>
                                        <SelectItem value="RETURN">Customer return</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-medium">
                                    {adjustType === "ADJUSTMENT" ? "Actual Count Counted *" : "Quantity Delta *"}
                                </Label>
                                <Input 
                                    type="number" 
                                    step="any"
                                    min="0"
                                    placeholder="Enter quantity" 
                                    value={adjustQty}
                                    onChange={(e) => setAdjustQty(e.target.value)}
                                    required
                                    className="text-xs font-mono"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-xs font-medium">Reference # (Optional)</Label>
                                <Input aria-label="Reference # (Optional)" 
                                    placeholder="PO-2026-001 or AUDIT-04" 
                                    value={adjustReference}
                                    onChange={(e) => setAdjustReference(e.target.value)}
                                    className="text-xs font-mono"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label className="text-xs font-medium">Reason / operational notes</Label>
                            <Textarea aria-label="Reason / operational notes" 
                                placeholder="Explain the context for this inventory modification..."
                                value={adjustReason}
                                onChange={(e) => setAdjustReason(e.target.value)}
                                rows={2}
                                className="text-xs"
                            />
                        </div>

                        {/* Live Calculation Preview Banner */}
                        {adjustQty && activeAdjustProduct && (
                            <div className="p-3 bg-muted/60 rounded-lg text-xs space-y-1">
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Current Depot Balance:</span>
                                    <span className="font-mono font-medium">{currentWarehouseStock} {activeAdjustProduct.unit}</span>
                                </div>
                                <div className="flex justify-between text-primary font-semibold">
                                    <span>New Depot Balance:</span>
                                    <span className="tabular-nums">{previewNewQty()} {activeAdjustProduct.unit}</span>
                                </div>
                            </div>
                        )}

                        <DialogFooter className="pt-2">
                            <Button 
                                type="button" 
                                variant="outline" 
                                size="sm" 
                                onClick={() => setIsAdjustOpen(false)}
                                disabled={isSubmittingAdjust}
                            >
                                Cancel
                            </Button>
                            <Button 
                                type="submit" 
                                size="sm" 
                                disabled={isSubmittingAdjust}
                                className="gap-2"
                            >
                                {isSubmittingAdjust && <Loader2 className="h-4 w-4 animate-spin" />}
                                Commit Adjustment
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* MODAL 2: Transfer Stock Dialog */}
            <Dialog open={isTransferOpen} onOpenChange={setIsTransferOpen}>
                <DialogContent className="sm:max-w-[500px]">
                    <DialogHeader>
                        <DialogTitle>Transfer stock between warehouses</DialogTitle>
                        <DialogDescription className="text-xs">
                            Relocate inventory from one facility to another with automatic ledger reconciliation.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleTransferSubmit} className="space-y-4 py-2">
                        <div className="space-y-2">
                            <Label className="text-xs font-medium">Product Item *</Label>
                            <Select value={transferProductId} onValueChange={setTransferProductId}>
                                <SelectTrigger aria-label="Product item" className="text-xs">
                                    <SelectValue placeholder="Select product" />
                                </SelectTrigger>
                                <SelectContent>
                                    {initialData.products.map(p => (
                                        <SelectItem key={p.id} value={p.id}>
                                            {p.name} {p.sku ? `(${p.sku})` : ""}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-medium">Origin Facility *</Label>
                                <Select value={transferFromWarehouseId} onValueChange={setTransferFromWarehouseId}>
                                    <SelectTrigger aria-label="Origin facility" className="text-xs">
                                        <SelectValue placeholder="Source" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {initialData.warehouses.map(w => (
                                            <SelectItem key={w.id} value={w.id}>{w.name} ({w.code})</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label className="text-xs font-medium">Destination Facility *</Label>
                                <Select value={transferToWarehouseId} onValueChange={setTransferToWarehouseId}>
                                    <SelectTrigger aria-label="Destination facility" className="text-xs">
                                        <SelectValue placeholder="Destination" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {initialData.warehouses.map(w => (
                                            <SelectItem 
                                                key={w.id} 
                                                value={w.id} 
                                                disabled={w.id === transferFromWarehouseId}
                                            >
                                                {w.name} ({w.code})
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-medium">Units to Transfer *</Label>
                                <Input aria-label="Units to transfer" 
                                    type="number" 
                                    step="any"
                                    min="1"
                                    placeholder="Enter units to transfer" 
                                    value={transferQty}
                                    onChange={(e) => setTransferQty(e.target.value)}
                                    required
                                    className="text-xs font-mono"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-xs font-medium">Waybill / transfer ref</Label>
                                <Input aria-label="Waybill / transfer ref" 
                                    placeholder="TRF-2026-09" 
                                    value={transferReference}
                                    onChange={(e) => setTransferReference(e.target.value)}
                                    className="text-xs font-mono"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label className="text-xs font-medium">Dispatch note</Label>
                            <Input aria-label="Dispatch note" 
                                placeholder="Enter dispatch note"
                                value={transferReason}
                                onChange={(e) => setTransferReason(e.target.value)}
                                className="text-xs"
                            />
                        </div>

                        <DialogFooter className="pt-2">
                            <Button 
                                type="button" 
                                variant="outline" 
                                size="sm" 
                                onClick={() => setIsTransferOpen(false)}
                                disabled={isSubmittingTransfer}
                            >
                                Cancel
                            </Button>
                            <Button 
                                type="submit" 
                                size="sm" 
                                disabled={isSubmittingTransfer}
                                className="gap-2"
                            >
                                {isSubmittingTransfer && <Loader2 className="h-4 w-4 animate-spin" />}
                                Execute Transfer
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>


            {/* MODAL 4: Barcode Scanner Desk */}
            <BarcodeScannerModal 
                isOpen={isScannerOpen}
                onClose={() => setIsScannerOpen(false)}
                warehouses={initialData.warehouses}
                onStockUpdated={() => {
                    startTransition(() => {
                        router.refresh()
                    })
                }}
            />

            {/* MODAL 5: Barcode Label Printing Studio */}
            <BarcodeLabelPrinter 
                isOpen={isLabelPrinterOpen}
                onClose={() => setIsLabelPrinterOpen(false)}
                products={selectedProductsForLabel}
            />
        </div>
    )
}
