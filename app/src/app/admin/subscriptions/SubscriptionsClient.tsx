"use client"
import { planName } from "@/lib/plan-config-shared"
import type { PlanTier } from "@/lib/saas-subscription-engine"
import { unwrap } from "@/lib/action-result"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { 
    Receipt, 
    CreditCard, 
    TrendingUp, 
    Clock, 
    Building2, 
    Calendar, 
    Printer, 
    MoreHorizontal
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { 
    DropdownMenu, 
    DropdownMenuContent, 
    DropdownMenuItem, 
    DropdownMenuLabel, 
    DropdownMenuSeparator, 
    DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu"
import { extendTenantTrial, type getPlatformSubscriptions } from "@/app/actions/saas/admin"
import { formatSaaSInvoiceReceiptHtml } from "@/lib/saas-subscription-engine"
import { toast } from "sonner"
import { format } from "date-fns"
import { errorMessage } from "@/lib/utils";
import { trialActive } from "@/lib/trial"

type PlatformSubscriptions = Awaited<ReturnType<typeof getPlatformSubscriptions>>

interface SubscriptionsClientProps {
    data: {
        totalTenants: number
        totalMrr: number
        payingTenants?: number
        planCounts: Record<string, number>
        tenants: PlatformSubscriptions["tenants"]
        invoices: PlatformSubscriptions["invoices"]
    }
}

export function SubscriptionsClient({ data }: SubscriptionsClientProps) {
    const router = useRouter()
    const [activeTab, setActiveTab] = useState<"tenants" | "invoices">("tenants")
    const [isLoading, setIsLoading] = useState(false)

    const handleExtendTrial = async (tenantId: string) => {
        try {
            setIsLoading(true)
            unwrap(await extendTenantTrial(tenantId, 7))
            toast.success("Trial extended by 7 days")
            router.refresh()
        } catch (error) {
            toast.error(errorMessage(error) || "Failed to extend trial")
        } finally {
            setIsLoading(false)
        }
    }

    const printReceipt = (inv: PlatformSubscriptions["invoices"][number]) => {
        const win = window.open("", "_blank")
        if (win) {
            win.document.write(formatSaaSInvoiceReceiptHtml(inv))
            win.document.close()
            win.focus()
            setTimeout(() => win.print(), 250)
        }
    }

    const formatCurrency = (amt: number) => {
        return new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 0
        }).format(amt)
    }

    return (
        <div className="space-y-6 max-w-7xl mx-auto px-4 pb-12">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-5">
                <div>
                    <div className="flex items-center gap-2">
                        <h1 className="text-xl font-semibold tracking-tight">Platform subscriptions & billing</h1>
                        <Badge variant="outline" className="text-xs font-semibold border-primary/20 bg-primary/5">
                            Revenue engine
                        </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        Track SaaS subscription tiers, MRR/ARR monetization telemetry, and issued B2B billing receipts.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Link href="/admin/pricing">
                        <Button variant="outline" size="sm" className="text-xs font-semibold gap-1.5">
                            <CreditCard className="h-3.5 w-3.5" />
                            Manage pricing plans
                        </Button>
                    </Link>
                </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Card className="border-primary/10 shadow-sm bg-card">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <div className="text-xs font-semibold text-muted-foreground">Estimated MRR</div>
                            <div className="text-xl font-semibold mt-1 text-foreground">
                                {formatCurrency(data.totalMrr)}
                            </div>
                            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                                From {data.payingTenants ?? 0} paying tenant{data.payingTenants === 1 ? "" : "s"} (trials excluded)
                            </span>
                        </div>
                        <TrendingUp className="h-5 w-5 text-muted-foreground" />
                    </CardContent>
                </Card>

                <Card className="border-primary/10 shadow-sm bg-card">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <div className="text-xs font-semibold text-muted-foreground">Annualized ARR</div>
                            <div className="text-xl font-semibold mt-1 text-foreground">
                                {formatCurrency(data.totalMrr * 12)}
                            </div>
                            <span className="text-xs font-semibold">Annual projected</span>
                        </div>
                        <Receipt className="h-5 w-5 text-muted-foreground" />
                    </CardContent>
                </Card>

                <Card className="border-primary/10 shadow-sm bg-card">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <div className="text-xs font-semibold text-muted-foreground">Active tenants</div>
                            <div className="text-xl font-semibold mt-1 text-foreground">
                                {data.totalTenants}
                            </div>
                            <span className="text-xs text-muted-foreground">Across all regions</span>
                        </div>
                        <Building2 className="h-5 w-5 text-muted-foreground" />
                    </CardContent>
                </Card>

                <Card className="border-primary/10 shadow-sm bg-card">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <div className="text-xs font-semibold text-muted-foreground">Active trials</div>
                            <div className="text-xl font-semibold mt-1 text-foreground">
                                {data.tenants.filter(t => trialActive(t.isTrial, t.trialEndsAt)).length}
                            </div>
                            <span className="text-xs text-amber-700 dark:text-amber-400 font-semibold">Not yet ended</span>
                        </div>
                        <Clock className="h-5 w-5 text-muted-foreground" />
                    </CardContent>
                </Card>
            </div>

            {/* Tier Breakdown Pills */}
            <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl border bg-card text-xs">
                <span className="font-semibold text-muted-foreground mr-1">Plan Distribution:</span>
                <span className="px-2.5 py-1 rounded-full bg-slate-500/10 text-slate-700 dark:text-slate-300 font-semibold border">
                    FREE: {data.planCounts["FREE"] || 0}
                </span>
                <span className="px-2.5 py-1 rounded-full font-semibold border">
                    BASIC: {data.planCounts["BASIC"] || 0}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-500/20">
                    PRO: {data.planCounts["PRO"] || 0}
                </span>
                <span className="px-2.5 py-1 rounded-full font-semibold border">
                    ENTERPRISE: {data.planCounts["ENTERPRISE"] || 0}
                </span>
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center gap-2 border-b">
                <button
                    onClick={() => setActiveTab("tenants")}
                    className={`pb-3 px-3 text-sm font-semibold border-b-2 transition-colors ${
                        activeTab === "tenants"
                            ? "border-primary text-primary"
                            : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                >
                    Tenant subscription ledger ({data.tenants.length})
                </button>
                <button
                    onClick={() => setActiveTab("invoices")}
                    className={`pb-3 px-3 text-sm font-semibold border-b-2 transition-colors ${
                        activeTab === "invoices"
                            ? "border-primary text-primary"
                            : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                >
                    Issued subscription invoices ({data.invoices.length})
                </button>
            </div>

            {/* Tab 1: Tenant Subscriptions */}
            {activeTab === "tenants" && (
                <Card className="border-primary/10 shadow-sm bg-card overflow-hidden">
                    <CardContent className="p-0">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[280px]">Organization</TableHead>
                                    <TableHead>Subscription tier</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead>Trial expiration</TableHead>
                                    <TableHead>Registered</TableHead>
                                    <TableHead className="text-right pr-6">Action</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {data.tenants.map(t => (
                                    <TableRow key={t.id} className="hover:bg-primary/5 transition-colors">
                                        <TableCell>
                                            <Link href={`/admin/tenants/${t.id}`} className="flex items-center gap-3 group">
                                                <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center font-semibold text-xs text-primary transition-transform">
                                                    {t.name.substring(0, 2).toUpperCase()}
                                                </div>
                                                <div className="flex flex-col min-w-0">
                                                    <span className="font-semibold text-sm group-hover:underline truncate text-foreground">
                                                        {t.name}
                                                    </span>
                                                    <span className="text-xs text-muted-foreground font-mono">
                                                        {t.domain || t.countryCode} • {t.currencyCode}
                                                    </span>
                                                </div>
                                            </Link>
                                        </TableCell>

                                        <TableCell>
                                            <Badge variant={t.plan === "FREE" ? "outline" : "default"} className="font-semibold text-xs">
                                                {planName((t.plan || "FREE") as PlanTier)}
                                            </Badge>
                                        </TableCell>

                                        <TableCell>
                                            <div className="flex items-center gap-1.5">
                                                <div className={`h-2 w-2 rounded-full ${t.isActive ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                                                <span className="text-xs font-medium">
                                                    {t.isActive ? "Active" : "Suspended"}
                                                </span>
                                            </div>
                                        </TableCell>

                                        <TableCell className="text-xs text-muted-foreground">
                                            {t.isTrial && t.trialEndsAt ? (
                                                <span className="text-amber-700 dark:text-amber-400 font-semibold flex items-center gap-1">
                                                    <Clock className="h-3 w-3" />
                                                    {format(new Date(t.trialEndsAt), "MMM d, yyyy")}
                                                </span>
                                            ) : (
                                                <span className="text-muted-foreground">Standard paid / non-trial</span>
                                            )}
                                        </TableCell>

                                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                            {format(new Date(t.createdAt), "MMM d, yyyy")}
                                        </TableCell>

                                        <TableCell className="text-right pr-6">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-primary/10 hover:text-primary" aria-label="More actions">
                                                        <MoreHorizontal className="h-4 w-4" />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end" className="w-48">
                                                    <DropdownMenuLabel>Billing operations</DropdownMenuLabel>
                                                    <DropdownMenuSeparator />
                                                    <DropdownMenuItem asChild className="gap-2 cursor-pointer text-xs">
                                                        <Link href={`/admin/tenants/${t.id}`}>
                                                            <Building2 className="h-3.5 w-3.5 opacity-70" />
                                                            View 360° Profile
                                                        </Link>
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem 
                                                        onClick={() => handleExtendTrial(t.id)}
                                                        disabled={isLoading}
                                                        className="gap-2 cursor-pointer text-xs"
                                                    >
                                                        <Calendar className="h-3.5 w-3.5 opacity-70" />
                                                        Extend Trial (+7d)
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {/* Tab 2: Issued Subscription Invoices */}
            {activeTab === "invoices" && (
                <Card className="border-primary/10 shadow-sm bg-card overflow-hidden">
                    <CardContent className="p-0">
                        {data.invoices.length > 0 ? (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Invoice #</TableHead>
                                        <TableHead>Client / tenant</TableHead>
                                        <TableHead>Date</TableHead>
                                        <TableHead>Tier & cycle</TableHead>
                                        <TableHead>Total paid</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead className="text-right pr-6">Receipt</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {data.invoices.map((inv) => (
                                        <TableRow key={`${inv.tenantId}-${inv.invoiceNumber}`} className="hover:bg-primary/5 transition-colors">
                                            <TableCell className="font-mono text-xs font-semibold">
                                                {inv.invoiceNumber}
                                            </TableCell>
                                            <TableCell className="text-xs font-semibold text-foreground">
                                                {inv.tenantName}
                                            </TableCell>
                                            <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                                {inv.issueDate && !Number.isNaN(new Date(inv.issueDate).getTime()) ? format(new Date(inv.issueDate), "MMM d, yyyy") : "—"}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-1.5">
                                                    <Badge variant="outline" className="text-xs font-semibold">
                                                        {inv.tier}
                                                    </Badge>
                                                    <span className="text-xs text-muted-foreground">
                                                        ({inv.billingCycle})
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-sm font-semibold">
                                                {inv.currency} {Number(inv.totalAmount || 0).toFixed(2)}
                                            </TableCell>
                                            <TableCell>
                                                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-xs font-semibold">
                                                    {inv.status || "PAID"}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right pr-6">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => printReceipt(inv)}
                                                    className="h-7 text-xs gap-1"
                                                >
                                                    <Printer className="h-3 w-3" />
                                                    Print slip
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        ) : (
                            <div className="text-center py-12 text-muted-foreground text-sm">
                                <Receipt className="h-8 w-8 mx-auto mb-2 opacity-30" />
                                <p className="font-semibold">No platform B2B invoices recorded yet.</p>
                                <p className="text-xs mt-0.5">Invoices generated for tenants on their profile page will appear here.</p>
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}
        </div>
    )
}
