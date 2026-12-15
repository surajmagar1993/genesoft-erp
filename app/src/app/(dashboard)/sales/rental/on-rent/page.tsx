import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getUnitsOnRent } from "@/app/actions/rental-invoices"
import { hireState } from "@/lib/rental-on-hire"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"
export const metadata = { title: "Units on rent | Genesoft ERP" }

const SHOW = [
    { key: "all", label: "All" },
    { key: "due", label: "Due back in 7 days" },
    { key: "overdue", label: "Overdue return" },
] as const

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" })

/** What each customer has out on rent right now, by unit (RENTAL_INVOICES_PLAN.md Step 4) */
export default async function UnitsOnRentPage({ searchParams }: { searchParams: Promise<{ show?: string; q?: string }> }) {
    const { show = "all", q = "" } = await searchParams
    const res = await getUnitsOnRent()
    if (!res.success) throw new Error(res.error)
    const { units, today } = res.data
    const needle = q.trim().toLowerCase()
    const rows = units.filter((u) => {
        const s = hireState(u.paidUntil, today)
        if (show === "due" && s !== "due") return false
        if (show === "overdue" && s !== "overdue") return false
        return !needle || [u.customer, u.name, u.serialNumber ?? "", u.assetCode].some((t) => t.toLowerCase().includes(needle))
    })
    const customers = new Set(rows.map((r) => r.contactId)).size
    const href = (next: { show?: string; q?: string }) => {
        const p = new URLSearchParams({ ...(show !== "all" ? { show } : {}), ...(q ? { q } : {}), ...next })
        if (p.get("show") === "all") p.delete("show")
        const s = p.toString()
        return `/sales/rental/on-rent${s ? `?${s}` : ""}`
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to rentals"><Link href="/sales/rental"><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <div>
                        <h1 className="text-xl font-semibold">Units on rent</h1>
                        <p className="text-sm text-muted-foreground">{rows.length} unit{rows.length === 1 ? "" : "s"} with {customers} customer{customers === 1 ? "" : "s"}</p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline"><Link href="/sales/rental/customers">Rental customers</Link></Button>
                    <Button asChild variant="outline"><Link href="/sales/rental/invoices">Rental invoices</Link></Button>
                    {units.length > 0 && <Button asChild><Link href="/sales/rental/returns/new">Receive units back</Link></Button>}
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <nav aria-label="Show units" className="flex flex-wrap gap-1">
                    {SHOW.map((s) => (
                        <Button key={s.key} asChild size="sm" variant={show === s.key ? "secondary" : "ghost"}>
                            <Link href={href({ show: s.key })} aria-current={show === s.key ? "page" : undefined}>{s.label}</Link>
                        </Button>
                    ))}
                </nav>
                <form action="/sales/rental/on-rent" className="ml-auto flex gap-2" role="search">
                    {show !== "all" && <input type="hidden" name="show" value={show} />}
                    <label htmlFor="on-rent-q" className="sr-only">Search units on rent</label>
                    <input id="on-rent-q" name="q" defaultValue={q} placeholder="Customer, item or serial number" className="h-9 w-64 rounded-md border bg-background px-3 text-sm" />
                    <Button type="submit" size="sm" variant="outline">Search</Button>
                </form>
            </div>

            {rows.length === 0 ? (
                <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{units.length ? "No units match." : "Nothing is out on rent right now."}</p>
            ) : (
                <div className="overflow-x-auto rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Customer</TableHead>
                                <TableHead>Unit</TableHead>
                                <TableHead>Item</TableHead>
                                <TableHead>Out since</TableHead>
                                <TableHead>Paid until</TableHead>
                                <TableHead>Rental invoice</TableHead>
                                <TableHead><span className="sr-only">Sell</span></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((u) => {
                                const s = hireState(u.paidUntil, today)
                                return (
                                    <TableRow key={u.hireId}>
                                        <TableCell><Link className="underline underline-offset-2" href={`/sales/rental/customers/${u.contactId}`}>{u.customer}</Link></TableCell>
                                        <TableCell className="whitespace-nowrap">{u.serialNumber ? `S/N ${u.serialNumber}` : u.assetCode}</TableCell>
                                        <TableCell>{u.name}</TableCell>
                                        <TableCell className="whitespace-nowrap tabular-nums">{day(u.outDate)}</TableCell>
                                        <TableCell className={cn("whitespace-nowrap tabular-nums", s === "overdue" && "text-danger", s === "due" && "text-warning")}>
                                            {day(u.paidUntil)}{s === "overdue" ? " (overdue)" : s === "due" ? " (due back soon)" : ""}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            {u.invoiceId ? <Link className="font-mono text-sm underline underline-offset-2" href={`/sales/rental/invoices/${u.invoiceId}`}>{u.invoiceNumber}</Link> : "—"}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-right">
                                            {/* The renting customer buys the unit: a sales invoice for it ends the hire when issued */}
                                            {u.sellProductId && (
                                                <Link className="text-sm underline underline-offset-2" href={`/sales/invoices/new?${new URLSearchParams({ customerId: u.contactId, productId: u.sellProductId, serial: u.serialNumber ?? "" })}`} aria-label={`Sell ${u.serialNumber} to ${u.customer}`}>
                                                    Sell to customer
                                                </Link>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
