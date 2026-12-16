import { getSupportTickets } from "@/app/actions/saas/admin"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Clock, Building2, ChevronRight, CheckCircle2, Inbox } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import Link from "next/link"

export const metadata = { title: "Support inbox | Super Admin" }

export default async function SupportInboxPage() {
    const tickets = await getSupportTickets()

    const getStatusVariant = (status: string) => {
        switch (status) {
            case "OPEN": return "destructive"
            case "IN_PROGRESS": return "default"
            case "RESOLVED": return "secondary"
            case "CLOSED": return "outline"
            default: return "outline"
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">Support command</h1>
                    <p className="text-muted-foreground mt-1">
                        Unified inbox for platform-wide tenant assistance.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Badge variant="outline" className="bg-danger-tint text-danger border-danger/30">
                        {tickets.filter((t) => t.status === "OPEN").length} urgent
                    </Badge>
                    <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20">
                        {tickets.length} total tickets
                    </Badge>
                </div>
            </div>

            <Card className="border-primary/10 shadow-sm bg-card overflow-hidden">
                <CardHeader className="bg-muted/30 border-b">
                    <div className="flex items-center gap-2">
                        <Inbox className="h-5 w-5 text-muted-foreground" />
                        <CardTitle>Global inbox</CardTitle>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <Table>
                        <TableHeader>
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="w-[400px]">Issue & tenant</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Priority</TableHead>
                                <TableHead>Last activity</TableHead>
                                <TableHead className="text-right pr-6">Action</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {tickets.length > 0 ? (
                                tickets.map((ticket) => (
                                    <TableRow key={ticket.id} className="group hover:bg-primary/5 transition-colors">
                                        <TableCell>
                                            <div className="flex flex-col gap-1">
                                                <span className="font-semibold text-sm tracking-tight group-hover:text-primary transition-colors">
                                                    {ticket.subject}
                                                </span>
                                                <div className="flex items-center gap-2 text-xs text-muted-foreground font-semibold">
                                                    <Building2 className="h-3 w-3" />
                                                    {ticket.tenant.name}
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant={getStatusVariant(ticket.status)} className="text-xs font-semibold h-5">
                                                {ticket.status}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex items-center gap-1.5">
                                                <div className={cn(
                                                    "h-1.5 w-1.5 rounded-full",
                                                    ticket.priority === 'HIGH' ? "bg-danger" :
                                                    ticket.priority === 'MEDIUM' ? "bg-warning" : "bg-success"
                                                )} />
                                                <span className="text-xs font-semibold">{ticket.priority}</span>
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                <Clock className="h-3 w-3" />
                                                {formatDistanceToNow(new Date(ticket.updatedAt))} ago
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-right pr-6">
                                            <Link href={`/admin/support/${ticket.id}`}>
                                                <Button variant="ghost" size="sm" className="gap-2 transition">
                                                    Respond
                                                    <ChevronRight className="h-3.5 w-3.5" />
                                                </Button>
                                            </Link>
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={5} className="h-48 text-center text-muted-foreground">
                                        <div className="flex flex-col items-center justify-center gap-3">
                                            <CheckCircle2 className="h-10 w-10 opacity-20" />
                                            <p className="font-medium text-lg">No open tickets</p>
                                            <p className="text-sm text-muted-foreground">All platform enquiries have been addressed.</p>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    )
}

function cn(...classes: unknown[]) {
    return classes.filter(Boolean).join(' ')
}
