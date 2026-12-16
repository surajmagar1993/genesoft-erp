"use client"

import { confirmAction } from "@/components/confirm-dialog"
import { useTaxRegime } from "@/hooks/use-tax-regime"
import { useState, useTransition, useMemo } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Plus, Search, Package, Pencil, Trash2, Loader2 } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import { RentalOverviewData, RentalAssetRecord, createRentalAsset, updateRentalAsset, deleteRentalAsset } from "@/app/actions/rental"
import { AssetCondition, RentalAssetStatus } from "@prisma/client"
import { RequireRole } from "@/components/auth/role-context"
import { unwrap } from "@/lib/action-result"

interface RentalClientProps {
    initialData: RentalOverviewData
}

/** Rentals home: the rental units register (fleet). Rentals themselves are rental invoices (RENTAL_INVOICES_PLAN.md) */
export function RentalClient({ initialData }: RentalClientProps) {
    const { formatMoney } = useTaxRegime()
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    // Straight from the server, so router.refresh() after a change shows it
    const data: RentalOverviewData = initialData

    const [assetSearch, setAssetSearch] = useState("")
    const [assetCategoryFilter, setAssetCategoryFilter] = useState<string>("all")
    const [assetStatusFilter, setAssetStatusFilter] = useState<string>("all")
    const [isNewAssetOpen, setIsNewAssetOpen] = useState(false)
    const [isEditAssetOpen, setIsEditAssetOpen] = useState(false)
    const [selectedAssetForEdit, setSelectedAssetForEdit] = useState<RentalAssetRecord | null>(null)

    // Form: New Asset
    const [newAsset, setNewAsset] = useState<{
        name: string
        category: string
        assetCode: string
        serialNumber: string
        dailyRate: number
        weeklyRate: number
        monthlyRate: number
        securityDeposit: number
        condition: AssetCondition
        warehouseId: string
        productId: string
        description: string
    }>({
        name: "",
        category: "Heavy Machinery",
        assetCode: "",
        serialNumber: "",
        dailyRate: 0,
        weeklyRate: 0,
        monthlyRate: 0,
        securityDeposit: 0,
        condition: AssetCondition.EXCELLENT,
        warehouseId: "",
        productId: "",
        description: "",
    })

    // Categories list derived from assets
    const categories = useMemo(() => {
        const set = new Set(data.assets.map(a => a.category))
        return Array.from(set)
    }, [data.assets])

    // Filtered Assets
    const filteredAssets = useMemo(() => {
        return data.assets.filter(asset => {
            const matchesSearch =
                asset.name.toLowerCase().includes(assetSearch.toLowerCase()) ||
                asset.assetCode.toLowerCase().includes(assetSearch.toLowerCase()) ||
                asset.category.toLowerCase().includes(assetSearch.toLowerCase()) ||
                (asset.serialNumber && asset.serialNumber.toLowerCase().includes(assetSearch.toLowerCase()))

            const matchesCategory =
                assetCategoryFilter === "all" || asset.category === assetCategoryFilter

            const matchesStatus =
                assetStatusFilter === "all" || asset.status === assetStatusFilter

            return matchesSearch && matchesCategory && matchesStatus
        })
    }, [data.assets, assetSearch, assetCategoryFilter, assetStatusFilter])

    const handleCreateAsset = () => {
        if (!newAsset.name.trim()) {
            toast.error("Asset name is required")
            return
        }
        if (newAsset.dailyRate <= 0) {
            toast.error("Daily rate must be greater than 0")
            return
        }

        startTransition(async () => {
            try {
                unwrap(await createRentalAsset({
                    name: newAsset.name,
                    category: newAsset.category,
                    assetCode: newAsset.assetCode || undefined,
                    serialNumber: newAsset.serialNumber || undefined,
                    dailyRate: newAsset.dailyRate,
                    weeklyRate: newAsset.weeklyRate || undefined,
                    monthlyRate: newAsset.monthlyRate || undefined,
                    securityDeposit: newAsset.securityDeposit,
                    condition: newAsset.condition,
                    warehouseId: newAsset.warehouseId || undefined,
                    productId: newAsset.productId || undefined,
                    description: newAsset.description || undefined,
                }))

                toast.success("Rental asset added")
                setIsNewAssetOpen(false)
                setNewAsset({
                    name: "",
                    category: "Heavy Machinery",
                    assetCode: "",
                    serialNumber: "",
                    dailyRate: 0,
                    weeklyRate: 0,
                    monthlyRate: 0,
                    securityDeposit: 0,
                    condition: AssetCondition.EXCELLENT,
                    warehouseId: "",
                    productId: "",
                    description: "",
                })
                router.refresh()
            } catch (err: unknown) {
                toast.error(err instanceof Error ? err.message : "Failed to register asset")
            }
        })
    }

    const handleDeleteAsset = async (id: string) => {
        if (!(await confirmAction("Are you sure you want to delete this asset?"))) return

        startTransition(async () => {
            try {
                unwrap(await deleteRentalAsset(id))
                toast.success("Asset deleted successfully")
                router.refresh()
            } catch (err: unknown) {
                toast.error(err instanceof Error ? err.message : "Failed to delete asset")
            }
        })
    }

    const handleEditAssetSubmit = () => {
        if (!selectedAssetForEdit) return

        startTransition(async () => {
            try {
                unwrap(await updateRentalAsset(selectedAssetForEdit.id, {
                    name: selectedAssetForEdit.name,
                    category: selectedAssetForEdit.category,
                    serialNumber: selectedAssetForEdit.serialNumber || undefined,
                    dailyRate: selectedAssetForEdit.dailyRate,
                    weeklyRate: selectedAssetForEdit.weeklyRate || undefined,
                    monthlyRate: selectedAssetForEdit.monthlyRate || undefined,
                    securityDeposit: selectedAssetForEdit.securityDeposit,
                    condition: selectedAssetForEdit.condition,
                    status: selectedAssetForEdit.status,
                    warehouseId: selectedAssetForEdit.warehouseId || undefined,
                    description: selectedAssetForEdit.description || undefined,
                }))

                toast.success("Asset updated successfully")
                setIsEditAssetOpen(false)
                setSelectedAssetForEdit(null)
                router.refresh()
            } catch (err: unknown) {
                toast.error(err instanceof Error ? err.message : "Failed to update asset")
            }
        })
    }

    const getAssetStatusBadge = (status: RentalAssetStatus) => {
        switch (status) {
            case RentalAssetStatus.AVAILABLE:
                return <Badge className="bg-success-tint text-success border-success/30">Available</Badge>
            case RentalAssetStatus.RENTED:
                return <Badge variant="secondary" className="">Rented out</Badge>
            case RentalAssetStatus.MAINTENANCE:
                return <Badge className="bg-warning-tint text-warning border-warning/30">Maintenance</Badge>
            default:
                return <Badge variant="secondary">{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>
        }
    }

    const getConditionBadge = (condition: AssetCondition) => {
        switch (condition) {
            case AssetCondition.EXCELLENT:
                return <Badge variant="outline" className="text-success border-success/30">Excellent</Badge>
            case AssetCondition.GOOD:
                return <Badge variant="outline" className="">Good</Badge>
            case AssetCondition.FAIR:
                return <Badge variant="outline" className="text-warning border-warning/30">Fair</Badge>
            case AssetCondition.DAMAGED:
                return <Badge variant="destructive">Damaged</Badge>
            case AssetCondition.UNDER_MAINTENANCE:
                return <Badge variant="outline" className="">Servicing</Badge>
            default:
                return <Badge variant="outline">{condition}</Badge>
        }
    }

    const stats: [string, number][] = [
        ["Units", data.stats.totalAssets],
        ["Available", data.stats.availableAssets],
        ["On rent", data.stats.rentedAssets],
        ["In maintenance", data.stats.maintenanceAssets],
    ]

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">Rentals</h1>
                    <p className="text-muted-foreground text-sm">The units you rent out. Rent them on a rental invoice.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button asChild variant="outline">
                        <Link href="/sales/rental/invoices">Rental invoices</Link>
                    </Button>
                    <Button asChild variant="outline">
                        <Link href="/sales/rental/customers">Rental customers</Link>
                    </Button>
                    <Button asChild variant="outline">
                        <Link href="/sales/rental/on-rent">Units on rent</Link>
                    </Button>
                    <Button variant="outline" onClick={() => setIsNewAssetOpen(true)} className="gap-1.5">
                        <Package className="h-4 w-4" aria-hidden="true" />
                        Add unit
                    </Button>
                    <Button asChild variant="outline">
                        <Link href="/sales/rental/fleet/new">Add units in bulk</Link>
                    </Button>
                    <Button asChild className="gap-1.5">
                        <Link href="/sales/rental/invoices/new">
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            New rental invoice
                        </Link>
                    </Button>
                </div>
            </div>

            <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {stats.map(([label, n]) => (
                    <Card key={label}>
                        <CardContent>
                            <dt className="text-sm text-muted-foreground">{label}</dt>
                            <dd className="text-2xl font-semibold tabular-nums">{n}</dd>
                        </CardContent>
                    </Card>
                ))}
            </dl>

            <section aria-label="Rental units" className="space-y-4">
                    <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
                        <div className="flex flex-1 flex-wrap items-center gap-2 w-full sm:w-auto">
                            <div className="relative basis-full sm:basis-auto sm:flex-1 sm:max-w-xs">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Search unit, category or serial"
                                    aria-label="Search units"
                                    value={assetSearch}
                                    onChange={e => setAssetSearch(e.target.value)}
                                    className="pl-8"
                                />
                            </div>
                            <Select value={assetCategoryFilter} onValueChange={setAssetCategoryFilter}>
                                <SelectTrigger aria-label="Filter by category" className="w-[160px]">
                                    <SelectValue placeholder="All categories" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All categories</SelectItem>
                                    {categories.map(cat => (
                                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Select value={assetStatusFilter} onValueChange={setAssetStatusFilter}>
                                <SelectTrigger aria-label="Filter by status" className="w-[150px]">
                                    <SelectValue placeholder="All statuses" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All statuses</SelectItem>
                                    <SelectItem value={RentalAssetStatus.AVAILABLE}>Available</SelectItem>
                                    <SelectItem value={RentalAssetStatus.RENTED}>Rented out</SelectItem>
                                    <SelectItem value={RentalAssetStatus.MAINTENANCE}>Maintenance</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <Card>
                        <CardContent className="p-0">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Code</TableHead>
                                        <TableHead>Asset name</TableHead>
                                        <TableHead>Category</TableHead>
                                        <TableHead>Depot location</TableHead>
                                        <TableHead>Daily rate</TableHead>
                                        <TableHead>Weekly / monthly</TableHead>
                                        <TableHead>Deposit</TableHead>
                                        <TableHead>Condition</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredAssets.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={10} className="text-center py-12 text-muted-foreground">
                                                No assets found matching your search.
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        filteredAssets.map(asset => (
                                            <TableRow key={asset.id} className="hover:bg-muted/40">
                                                <TableCell className="font-mono text-xs font-semibold">
                                                    {asset.assetCode}
                                                </TableCell>
                                                <TableCell>
                                                    <div className="flex flex-col">
                                                        <span className="font-semibold text-sm">{asset.name}</span>
                                                        {asset.serialNumber && (
                                                            <span className="text-xs text-muted-foreground font-mono">
                                                                S/N: {asset.serialNumber}
                                                            </span>
                                                        )}
                                                        {asset.productName && asset.productName !== asset.name && (
                                                            <span className="text-xs text-muted-foreground">From item: {asset.productName}</span>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    <Badge variant="secondary" className="text-xs">
                                                        {asset.category}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell className="text-xs text-muted-foreground">
                                                    {asset.warehouseName || "Main Depot"}
                                                </TableCell>
                                                <TableCell className="font-semibold">
                                                    {formatMoney(Number(asset.dailyRate))}/day
                                                </TableCell>
                                                <TableCell className="text-xs text-muted-foreground">
                                                    <div>W: {asset.weeklyRate ? `${formatMoney(Number(asset.weeklyRate))}` : "—"}</div>
                                                    <div>M: {asset.monthlyRate ? `${formatMoney(Number(asset.monthlyRate))}` : "—"}</div>
                                                </TableCell>
                                                <TableCell className="text-xs font-medium">
                                                    {formatMoney(Number(asset.securityDeposit))}
                                                </TableCell>
                                                <TableCell>
                                                    {getConditionBadge(asset.condition)}
                                                </TableCell>
                                                <TableCell>
                                                    {getAssetStatusBadge(asset.status)}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        <Button
 size="icon-sm"
                                                            variant="ghost"
                                                            className="text-muted-foreground hover:text-foreground"
                                                            onClick={() => {
                                                                setSelectedAssetForEdit(asset)
                                                                setIsEditAssetOpen(true)
                                                            }}
                                                         aria-label="Edit">
                                                            <Pencil className="h-3.5 w-3.5" />
                                                        </Button>
                                                        <RequireRole min="MANAGER"><Button
 size="icon-sm"
                                                            variant="ghost"
                                                            className="text-muted-foreground hover:text-destructive"
                                                            disabled={asset.status === RentalAssetStatus.RENTED}
                                                            onClick={() => handleDeleteAsset(asset.id)}
                                                         aria-label="Delete">
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button></RequireRole>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
            </section>

            <Dialog open={isNewAssetOpen} onOpenChange={setIsNewAssetOpen}>
                <DialogContent className="sm:max-w-[580px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Package className="h-5 w-5 text-primary" />
                            Register rental asset
                        </DialogTitle>
                        <DialogDescription>
                            Add new machinery, vehicles, studio tech, or equipment into the leasing catalog.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3.5 py-2">
                        {data.availableProducts.length > 0 && (
                            <div className="space-y-1.5">
                                <Label>Make from an inventory item</Label>
                                <Select
                                    value={newAsset.productId || "none"}
                                    onValueChange={val => {
                                        const p = data.availableProducts.find(x => x.id === val)
                                        setNewAsset(prev => p
                                            ? { ...prev, productId: p.id, name: p.name, category: p.category || prev.category, description: p.description || prev.description }
                                            : { ...prev, productId: "" })
                                    }}
                                >
                                    <SelectTrigger aria-label="Make from an inventory item">
                                        <SelectValue>{data.availableProducts.find(x => x.id === newAsset.productId)?.name ?? "None (enter the details below)"}</SelectValue>
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">None (enter the details below)</SelectItem>
                                        {data.availableProducts.map(p => (
                                            <SelectItem key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ""}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">Fills in the name, category and description from Items and keeps the asset linked to it.</p>
                            </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label>Asset name *</Label>
                                <Input aria-label="Asset name"
                                    placeholder="Enter asset name"
                                    value={newAsset.name}
                                    onChange={e => setNewAsset(prev => ({ ...prev, name: e.target.value }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Category *</Label>
                                <Input aria-label="Category"
                                    placeholder="Enter category"
                                    value={newAsset.category}
                                    onChange={e => setNewAsset(prev => ({ ...prev, category: e.target.value }))}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label>Asset code (optional)</Label>
                                <Input aria-label="Asset Code (Optional)"
                                    placeholder="Enter asset code, or leave blank for the next number"
                                    value={newAsset.assetCode}
                                    onChange={e => setNewAsset(prev => ({ ...prev, assetCode: e.target.value }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Serial number / VIN</Label>
                                <Input aria-label="Serial number / VIN"
                                    placeholder="Enter serial number or VIN"
                                    value={newAsset.serialNumber}
                                    onChange={e => setNewAsset(prev => ({ ...prev, serialNumber: e.target.value }))}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="space-y-1.5">
                                <Label>Daily rate *</Label>
                                <Input aria-label="Daily rate"
                                    type="number"
                                    placeholder="Daily rate"
                                    value={newAsset.dailyRate || ""}
                                    onChange={e => setNewAsset(prev => ({ ...prev, dailyRate: Number(e.target.value) }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Weekly rate</Label>
                                <Input aria-label="Weekly rate"
                                    type="number"
                                    placeholder="Optional"
                                    value={newAsset.weeklyRate || ""}
                                    onChange={e => setNewAsset(prev => ({ ...prev, weeklyRate: Number(e.target.value) }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Monthly rate</Label>
                                <Input aria-label="Monthly rate"
                                    type="number"
                                    placeholder="Optional"
                                    value={newAsset.monthlyRate || ""}
                                    onChange={e => setNewAsset(prev => ({ ...prev, monthlyRate: Number(e.target.value) }))}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label>Security deposit</Label>
                                <Input aria-label="Security deposit"
                                    type="number"
                                    placeholder="Deposit amount"
                                    value={newAsset.securityDeposit || ""}
                                    onChange={e => setNewAsset(prev => ({ ...prev, securityDeposit: Number(e.target.value) }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Depot warehouse</Label>
                                <Select
                                    value={newAsset.warehouseId}
                                    onValueChange={val => setNewAsset(prev => ({ ...prev, warehouseId: val }))}
                                >
                                    <SelectTrigger aria-label="Depot warehouse">
                                        <SelectValue placeholder="Select facility depot" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {data.availableWarehouses.map(w => (
                                            <SelectItem key={w.id} value={w.id}>
                                                {w.name} ({w.code})
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label>Description / specifications</Label>
                            <Textarea aria-label="Description / specifications"
                                rows={2}
                                placeholder="Technical specifications, capacity, maintenance schedule"
                                value={newAsset.description}
                                onChange={e => setNewAsset(prev => ({ ...prev, description: e.target.value }))}
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsNewAssetOpen(false)}>
                            Cancel
                        </Button>
                        <Button onClick={handleCreateAsset} disabled={isPending}>
                            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Register Asset
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* MODAL: PROCESS RETURN & DAMAGE INSPECTION */}
            {selectedAssetForEdit && (
                <Dialog open={isEditAssetOpen} onOpenChange={setIsEditAssetOpen}>
                    <DialogContent className="sm:max-w-[540px]">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <Pencil className="h-5 w-5 text-primary" />
                                Edit Asset #{selectedAssetForEdit.assetCode}
                            </DialogTitle>
                            <DialogDescription>
                                Modify asset rates, condition, and availability status.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-3 py-2">
                            <div className="space-y-1.5">
                                <Label>Asset name</Label>
                                <Input aria-label="Asset name"
                                    value={selectedAssetForEdit.name}
                                    onChange={e => setSelectedAssetForEdit(prev => prev ? { ...prev, name: e.target.value } : null)}
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label>Category</Label>
                                    <Input aria-label="Category"
                                        value={selectedAssetForEdit.category}
                                        onChange={e => setSelectedAssetForEdit(prev => prev ? { ...prev, category: e.target.value } : null)}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Serial number</Label>
                                    <Input aria-label="Serial number"
                                        value={selectedAssetForEdit.serialNumber || ""}
                                        onChange={e => setSelectedAssetForEdit(prev => prev ? { ...prev, serialNumber: e.target.value } : null)}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label>Daily rate</Label>
                                    <Input aria-label="Daily rate"
                                        type="number"
                                        value={selectedAssetForEdit.dailyRate}
                                        onChange={e => setSelectedAssetForEdit(prev => prev ? { ...prev, dailyRate: Number(e.target.value) } : null)}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Security deposit</Label>
                                    <Input aria-label="Security deposit"
                                        type="number"
                                        value={selectedAssetForEdit.securityDeposit}
                                        onChange={e => setSelectedAssetForEdit(prev => prev ? { ...prev, securityDeposit: Number(e.target.value) } : null)}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label>Condition</Label>
                                    <Select
                                        value={selectedAssetForEdit.condition}
                                        onValueChange={val => setSelectedAssetForEdit(prev => prev ? { ...prev, condition: val as AssetCondition } : null)}
                                    >
                                        <SelectTrigger aria-label="Condition">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value={AssetCondition.EXCELLENT}>Excellent</SelectItem>
                                            <SelectItem value={AssetCondition.GOOD}>Good</SelectItem>
                                            <SelectItem value={AssetCondition.FAIR}>Fair</SelectItem>
                                            <SelectItem value={AssetCondition.DAMAGED}>Damaged</SelectItem>
                                            <SelectItem value={AssetCondition.UNDER_MAINTENANCE}>Under maintenance</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Availability status</Label>
                                    <Select
                                        value={selectedAssetForEdit.status}
                                        onValueChange={val => setSelectedAssetForEdit(prev => prev ? { ...prev, status: val as RentalAssetStatus } : null)}
                                    >
                                        <SelectTrigger aria-label="Availability status">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value={RentalAssetStatus.AVAILABLE}>Available</SelectItem>
                                            <SelectItem value={RentalAssetStatus.RENTED}>Rented out</SelectItem>
                                            <SelectItem value={RentalAssetStatus.MAINTENANCE}>Maintenance</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        </div>

                        <DialogFooter>
                            <Button variant="outline" onClick={() => setIsEditAssetOpen(false)}>
                                Cancel
                            </Button>
                            <Button onClick={handleEditAssetSubmit} disabled={isPending}>
                                {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Save Changes
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    )
}
