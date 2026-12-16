import { getRecentSystemLogs } from "@/app/actions/saas/admin"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Terminal, Activity, AlertTriangle, Building2, CheckCircle2 as CheckCircleIcon } from "lucide-react"
import { format } from "date-fns"
import { PruneLogsButton } from "@/components/admin/prune-logs-button"

export const metadata = { title: "System logs | Super Admin" }

export default async function SystemLogsPage() {
    const logs = await getRecentSystemLogs()
    const errorCount = logs.filter((l) => l.level === "ERROR" || l.level === "FATAL").length
    const emailReady = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_DOMAIN)

    const getLevelVariant = (level: string) => {
        switch (level) {
            case "FATAL": return "destructive"
            case "ERROR": return "destructive"
            case "WARN": return "outline" // Amber handled via CSS
            case "INFO": return "secondary"
            default: return "outline"
        }
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">System logs</h1>
                    <p className="text-muted-foreground mt-1">
                        Real-time platform-wide infrastructure and application health logs.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                    <PruneLogsButton />
                </div>
            </div>

            <div className="grid gap-4 md:grid-cols-4 items-start">
                {/* Stats */}
                <Card className="md:col-span-1 border-primary/10 shadow-sm bg-card">
                    <CardHeader className="bg-muted/30 border-b">
                        <CardTitle className="text-sm font-semibold text-muted-foreground">
                            Health status
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold">Errors in these logs</span>
                                <Badge variant={errorCount ? "destructive" : "secondary"} className="h-5 text-xs font-semibold">
                                    {errorCount}
                                </Badge>
                            </div>
                        </div>

                        <Separator className="opacity-10" />

                        <div className="space-y-4">
                            <div className="flex items-center gap-3">
                                <div className="h-8 w-8 rounded bg-success-tint flex items-center justify-center text-success">
                                    <CheckCircleIcon className="h-4 w-4" />
                                </div>
                                <div>
                                    <p className="text-xs font-semibold leading-none">Database</p>
                                    <p className="text-xs text-muted-foreground">Connected</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <div className={`h-8 w-8 rounded flex items-center justify-center ${emailReady ? "bg-success-tint text-success" : "bg-warning-tint text-warning"}`}>
                                    {emailReady ? <CheckCircleIcon className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                                </div>
                                <div>
                                    <p className="text-xs font-semibold leading-none">Email sending</p>
                                    <p className="text-xs text-muted-foreground">{emailReady ? "Configured" : "Not configured (RESEND_API_KEY / RESEND_DOMAIN)"}</p>
                                </div>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Logs Table */}
                <Card className="md:col-span-3 border-primary/10 shadow-sm bg-card overflow-hidden">
                    <CardHeader className="bg-muted/30 border-b flex flex-row items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Terminal className="h-5 w-5 text-muted-foreground" />
                            <CardTitle>Platform audit trail</CardTitle>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <Table>
                            <TableHeader>
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="w-[120px]">Level</TableHead>
                                    <TableHead className="w-[200px]">Context/Tenant</TableHead>
                                    <TableHead>Event / message</TableHead>
                                    <TableHead className="w-[150px] text-right pr-6">Timestamp</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className="font-mono">
                                {logs.length > 0 ? (
                                    logs.map((log) => (
                                        <TableRow key={log.id} className="group hover:bg-muted/40 border-primary/5 transition">
                                            <TableCell>
                                                <Badge 
                                                    variant={getLevelVariant(log.level)} 
                                                    className={cn(
                                                        "text-xs font-semibold h-5",
                                                        log.level === 'WARN' && "border-warning/60 text-warning bg-warning-tint",
                                                        log.level === 'INFO' && "bg-success-tint text-success border-success/30"
                                                    )}
                                                >
                                                    {log.level}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2 truncate text-xs font-semibold text-foreground opacity-80">
                                                    <Building2 className="h-3 w-3 opacity-50 shrink-0" />
                                                    {log.tenant?.name || "System Core"}
                                                </div>
                                            </TableCell>
                                            <TableCell className="max-w-[400px]">
                                                <p className="text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap break-words line-clamp-3">
                                                    {log.message}
                                                </p>
                                                {(log.message.length > 240 || log.message.split("\n").length > 3) && (
                                                    <details className="mt-1">
                                                        <summary className="cursor-pointer text-xs text-muted-foreground">Full message</summary>
                                                        <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-2 text-xs">{log.message}</pre>
                                                    </details>
                                                )}
                                                {log.path && (
                                                    <span className="text-xs text-muted-foreground">
                                                        at: {log.path}
                                                    </span>
                                                )}
                                                {log.stack && (
                                                    <details className="mt-1">
                                                        <summary className="cursor-pointer text-xs text-muted-foreground">Stack trace</summary>
                                                        <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-2 text-xs">{log.stack}</pre>
                                                    </details>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-right pr-6 text-xs text-muted-foreground tabular-nums">
                                                {format(new Date(log.timestamp), "HH:mm:ss")}
                                                <span className="block text-xs text-muted-foreground">
                                                    {format(new Date(log.timestamp), "MMM dd")}
                                                </span>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={4} className="h-96 text-center text-muted-foreground">
                                            <div className="flex flex-col items-center justify-center gap-4">
                                                <div className="h-12 w-12 rounded-full border-2 border-dashed border-primary/20 flex items-center justify-center">
                                                    <Activity className="h-6 w-6 opacity-20" />
                                                </div>
                                                <p className="font-semibold text-lg opacity-40">No logs yet</p>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}

function cn(...classes: unknown[]) {
    return classes.filter(Boolean).join(' ')
}

function Separator({ className }: { className?: string }) {
    return <div className={cn("h-px w-full bg-border", className)} />
}
