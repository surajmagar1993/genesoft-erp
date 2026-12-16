import { planName } from "@/lib/plan-config-shared"
import type { PlanTier } from "@/lib/saas-subscription-engine"
import { getPlatformStats, getRecentSystemLogs, getDashboardCharts, getDatabaseHealth } from "@/app/actions/saas/admin"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Building2, Users, CreditCard, MessageSquare, AlertCircle, Activity, Database, Settings, Receipt, Globe } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { Badge } from "@/components/ui/badge"
import { DashboardCharts } from "./DashboardCharts"
import { Button } from "@/components/ui/button"
import Link from "next/link"

export const metadata = { title: "Admin dashboard | Super Admin" }


// Named on the server, so the browser renders the same text (no hydration mismatch)
const regionNames = new Intl.DisplayNames("en", { type: "region" })
function countryName(code: string) {
    try { return regionNames.of(code) ?? code } catch { return code }
}

export const dynamic = "force-dynamic"

export default async function AdminDashboardPage() {
    const stats = await getPlatformStats()
    const logs = await getRecentSystemLogs(1, 8)
    const charts = await getDashboardCharts()
    const health = await getDatabaseHealth()

    const cards = [
        {
            title: "Total tenants",
            value: stats.totalTenants,
            description: "Total registered businesses",
            icon: Building2
        },
        {
            title: "Active users",
            value: stats.totalUsers,
            description: "Total across all tenants",
            icon: Users
        },
        {
            title: "Estimated revenue",
            value: `₹${stats.revenueEst.toLocaleString()}`,
            description: "Monthly recurring revenue, converted to INR",
            icon: CreditCard
        },
        {
            title: "Open support tickets",
            value: stats.openTickets,
            description: "Awaiting response",
            icon: MessageSquare
        }
    ]

    const quickActions = [
        { title: "Manage tenants", href: "/admin/tenants", icon: Building2 },
        { title: "Global users", href: "/admin/users", icon: Users },
        { title: "Subscriptions", href: "/admin/subscriptions", icon: Receipt },
        { title: "Support inbox", href: "/admin/support", icon: MessageSquare },
        { title: "Global regions", href: "/admin/regions", icon: Globe },
        { title: "System settings", href: "/admin/settings", icon: Settings },
    ]

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-1">
                    <h1 className="text-xl font-semibold text-foreground">Platform overview</h1>
                    <p className="text-muted-foreground text-sm">Businesses, users, revenue and system health</p>
                </div>
                
                {/* Cluster Status Pill */}
                <div className="flex items-center gap-2 bg-card px-4 py-2 rounded-xl border border-primary/10 shadow-sm">
                    <span className="relative flex h-2.5 w-2.5">
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-success"></span>
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground">System {String(health.status).toLowerCase()}</span>
                </div>
            </div>

            {/* KPI Overview */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {cards.map((card) => (
                    <Card key={card.title}>
                        <div className="px-4">
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-medium text-muted-foreground">{card.title}</span>
                                <card.icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                            </div>
                            <div className="text-2xl font-semibold mt-1 text-foreground tabular-nums">{card.value}</div>
                            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1 font-medium">
                                {card.description}
                            </p>
                        </div>
                    </Card>
                ))}
            </div>

            {/* Visual Analytics */}
            <DashboardCharts growthData={charts.growthData} distributionData={charts.distributionData.map((d) => ({ ...d, name: countryName(d.name) }))} />

            {/* Quick Actions Panel */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {quickActions.map((action) => (
                    <Link key={action.title} href={action.href}>
                        <Card className="hover:bg-muted/50 transition-colors">
                            <CardContent className="px-3 flex items-center gap-2">
                                <action.icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                <span className="text-sm font-medium">{action.title}</span>
                            </CardContent>
                        </Card>
                    </Link>
                ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7 items-start">
                {/* Recent Tenants */}
                <Card className="lg:col-span-4 shadow-sm bg-card">
                    <CardHeader className="border-b bg-muted/20">
                        <div className="flex items-center justify-between">
                            <div>
                                <CardTitle>Recent subscriptions</CardTitle>
                                <CardDescription>Latest businesses to join the platform.</CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="divide-y divide-primary/5">
                            {stats.recentTenants.length > 0 ? (
                                stats.recentTenants.map((tenant) => (
                                    <div key={tenant.id} className="flex items-center gap-4 p-4 hover:bg-muted/30 transition-colors">
                                        <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center font-semibold text-primary text-sm shadow-sm">
                                            {tenant.name.substring(0, 2).toUpperCase()}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-semibold truncate text-foreground">{tenant.name}</p>
                                            <p className="text-xs text-muted-foreground">Registered {formatDistanceToNow(tenant.createdAt)} ago</p>
                                        </div>
                                        <div className="text-right flex flex-col items-end gap-1">
                                            <Badge variant={tenant.isTrial ? "secondary" : "default"} className="font-semibold text-xs h-5">
                                                {planName((tenant.plan || "FREE") as PlanTier)}
                                            </Badge>
                                            <span className="text-xs text-muted-foreground font-semibold">
                                                {tenant.trialEnded ? "Trial ended" : tenant.isTrial ? "Trial" : tenant.plan === "FREE" ? "Free" : tenant.comped ? "Given free" : "Paid"}
                                            </span>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="p-8 text-center text-muted-foreground">No recent signups</div>
                            )}
                        </div>
                        <div className="p-4 border-t bg-muted/10 text-center">
                            <Button variant="ghost" size="sm" className="text-primary hover:bg-primary/5" asChild>
                                <Link href="/admin/tenants">View all tenants</Link>
                            </Button>
                        </div>
                    </CardContent>
                </Card>

                {/* System Logs & Health */}
                <div className="lg:col-span-3 space-y-4">
                    {/* Database Health Card */}
                    <Card className="shadow-sm">
                       <CardHeader className="pb-2">
                           <div className="flex items-center gap-2">
                               <Database className="h-4 w-4 text-muted-foreground" />
                               <CardTitle>Database health</CardTitle>
                           </div>
                       </CardHeader>
                       <CardContent className="space-y-4">
                           <div className="flex items-center justify-between text-sm">
                               <span className="text-muted-foreground font-medium">Latency</span>
                               <span className="font-medium tabular-nums">{health.latency}</span>
                           </div>
                           <div className="flex items-center justify-between text-sm">
                               <span className="text-muted-foreground font-medium">Record count</span>
                               <span className="font-mono font-semibold">{((health.metrics?.tenants ?? 0) + (health.metrics?.users ?? 0) + (health.metrics?.logs ?? 0)).toLocaleString()}</span>
                           </div>
                           <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                               <div className="h-full bg-success w-[95%]" />
                           </div>
                       </CardContent>
                    </Card>

                    <Card className="shadow-sm bg-card">
                        <CardHeader className="border-b bg-muted/20">
                            <div className="flex items-center justify-between">
                                <div>
                                    <CardTitle>Incident monitor</CardTitle>
                                    <CardDescription>Recent system events.</CardDescription>
                                </div>
                                <Activity className="h-4 w-4 text-muted-foreground" />
                            </div>
                        </CardHeader>
                        <CardContent>
                            <div className="space-y-3">
                                {logs.length > 0 ? (
                                    logs.map((log) => (
                                        <div key={log.id} className="flex gap-3 text-sm group">
                                            <div className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${
                                                log.level === 'ERROR' || log.level === 'FATAL' ? 'bg-danger' : 
                                                log.level === 'WARN' ? 'bg-warning' : 'bg-success'
                                            }`} />
                                            <div className="space-y-1 min-w-0">
                                                <p title={log.message} className="font-mono text-xs leading-tight line-clamp-2 [overflow-wrap:anywhere] text-foreground">
                                                    {log.message}
                                                </p>
                                                <div className="flex items-center gap-2 text-xs text-muted-foreground font-semibold">
                                                    <span>{log.tenant?.name || "System"}</span>
                                                    <span>•</span>
                                                    <span>{formatDistanceToNow(new Date(log.timestamp))} ago</span>
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="py-6 flex flex-col items-center justify-center text-muted-foreground gap-2">
                                        <AlertCircle className="h-8 w-8 opacity-20" />
                                        <p className="text-sm font-medium">System status clear</p>
                                    </div>
                                )}
                            </div>
                            {logs.length > 0 && (
                                <Button variant="ghost" size="sm" className="mt-3 w-full text-primary hover:bg-primary/5" asChild>
                                    <Link href="/admin/logs">View all system logs</Link>
                                </Button>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    )
}
