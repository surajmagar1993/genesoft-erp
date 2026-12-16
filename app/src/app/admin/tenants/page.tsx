import { planName } from "@/lib/plan-config-shared"
import type { PlanTier } from "@/lib/saas-subscription-engine"
import { getTenants } from "@/app/actions/saas/admin"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Clock, Plus } from "lucide-react"
import { format } from "date-fns"
import { TenantActionsDropdown } from "@/components/admin/tenant-actions-dropdown"
import { TenantFilters } from "@/components/admin/tenant-filters"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { trialActive } from "@/lib/trial"

export const metadata = { title: "Tenants | Super Admin" }

export const dynamic = "force-dynamic"

export default async function TenantsPage(props: { 
  searchParams: Promise<{ [key: string]: string | string[] | undefined }> 
}) {
    const searchParams = await props.searchParams
    const page = Math.max(1, parseInt(searchParams.page as string) || 1)
    const { tenants, total, limit } = await getTenants({
        search: searchParams.search as string,
        plan: searchParams.plan as string,
        status: searchParams.status as string,
        page
    })
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const pageHref = (p: number) => {
        const query = new URLSearchParams()
        for (const key of ["search", "plan", "status"]) {
            const value = searchParams[key]
            if (typeof value === "string" && value) query.set(key, value)
        }
        query.set("page", String(p))
        return `/admin/tenants?${query.toString()}`
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">Tenant directory</h1>
                    <p className="text-muted-foreground mt-1">
                        Overview of all businesses registered across the platform.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <Badge variant="outline" className="px-3 py-1 font-semibold border-primary/20 bg-primary/5 hidden sm:inline-flex">
                        {total} total businesses
                    </Badge>
                    <Link href="/admin/tenants/new">
                        <Button className="gap-2 shadow-sm">
                            <Plus className="h-4 w-4" />
                            New tenant
                        </Button>
                    </Link>
                </div>
            </div>

            <TenantFilters />

            <Card className="border-primary/10 shadow-sm overflow-hidden bg-card">
                <CardHeader className="bg-muted/30 border-b">
                    <CardTitle>Subscriber list</CardTitle>
                    <CardDescription>
                        Manage subscription tiers, trial periods, and account access.
                    </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                    <Table>
                        <TableHeader>
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="w-[300px]">Company</TableHead>
                                <TableHead>Plan</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Trial ends</TableHead>
                                <TableHead className="text-right pr-6">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {tenants.map((tenant) => (
                                <TableRow key={tenant.id} className="group hover:bg-primary/5 transition-colors">
                                    <TableCell>
                                        <Link href={`/admin/tenants/${tenant.id}`} className="flex items-center gap-3 group-hover:text-primary transition-colors">
                                            <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center font-semibold text-primary transition-transform">
                                                {tenant.name.substring(0, 2).toUpperCase()}
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="font-semibold text-sm hover:underline">{tenant.name}</span>
                                                <span className="text-xs text-muted-foreground font-semibold tracking-tight">
                                                    ID: {tenant.id.split('-')[0]}...
                                                </span>
                                            </div>
                                        </Link>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex flex-col gap-1">
                                            <Badge variant={tenant.plan === "FREE" ? "outline" : "default"} className="w-fit text-xs">
                                                {planName((tenant.plan || "FREE") as PlanTier)}
                                            </Badge>
                                            {tenant.isTrial && (
                                                <span className="text-xs text-warning font-semibold">
                                                    {trialActive(tenant.isTrial, tenant.trialEndsAt) ? "Trial active" : "Trial ended"}
                                                </span>
                                            )}
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-2">
                                            <div className={`h-2.5 w-2.5 rounded-full ${tenant.isActive ? 'bg-success' : 'bg-danger'}`} />
                                            <span className="text-sm font-medium">
                                                {tenant.isActive ? "Active" : "Suspended"}
                                            </span>
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                            <Clock className="h-3 w-3" />
                                            {tenant.trialEndsAt ? format(new Date(tenant.trialEndsAt), "d MMM yyyy") : "N/A"}
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right pr-6">
                                        <TenantActionsDropdown tenant={tenant} />
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            {totalPages > 1 && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>Page {page} of {totalPages}</span>
                    <div className="flex gap-2">
                        {page > 1 ? (
                            <Link href={pageHref(page - 1)}><Button variant="outline" size="sm">Previous</Button></Link>
                        ) : (
                            <Button variant="outline" size="sm" disabled>Previous</Button>
                        )}
                        {page < totalPages ? (
                            <Link href={pageHref(page + 1)}><Button variant="outline" size="sm">Next</Button></Link>
                        ) : (
                            <Button variant="outline" size="sm" disabled>Next</Button>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
