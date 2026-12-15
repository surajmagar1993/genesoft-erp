import Link from "next/link"
import { notFound } from "next/navigation"
import { getRentalCustomer } from "@/app/actions/rental-invoices"
import { hireState } from "@/lib/rental-on-hire"
import { cn, isUuid } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusPill } from "@/components/documents/status-pill"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import { INVOICE_STATUS, INVOICE_TONE, formatDocDate, formatMoney } from "../../../invoices/invoice-status"
import type { ListParams } from "../../../invoices/invoice-list-data"
import { loadRentalCustomerList } from "../customer-list-data"
import { RentalCustomerListPane } from "../customer-list-pane"

export const dynamic = "force-dynamic"
export const metadata = { title: "Rental customer | Genesoft ERP" }

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

/** One rental customer beside the list: units on rent now, rental invoices, units returned */
export default async function RentalCustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ListParams> }) {
    const { id } = await params
    if (!isUuid(id)) notFound()
    const [c, list] = await Promise.all([getRentalCustomer(id), loadRentalCustomerList(await searchParams)])
    if (!c) notFound()
    const due = c.invoices.filter((i) => i.balance > 0)
    const owed = [...new Set(due.map((i) => i.currency))].map((cur) => formatMoney(due.filter((i) => i.currency === cur).reduce((n, i) => n + i.balance, 0), cur)).join(" + ")

    return (
        <DocumentWorkspace listLabel="Rental customer list" hasSelection list={<RentalCustomerListPane {...list} selectedId={id} />}>
            <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-card p-4">
                    <div>
                        <h2 className="text-xl font-semibold">{c.name}</h2>
                        <p className="text-sm text-muted-foreground">
                            {plural(c.onRent.length, "unit")} on rent · {plural(c.invoices.length, "rental invoice")} · {owed ? `${owed} due` : "nothing due"}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button asChild variant="outline"><Link href={`/crm/contacts/${c.contactId}`}>Customer page</Link></Button>
                        {c.onRent.length > 0 && <Button asChild variant="outline"><Link href={`/sales/rental/returns/new?customerId=${c.contactId}`}>Receive units back</Link></Button>}
                        <Button asChild><Link href={`/sales/rental/invoices/new?customerId=${c.contactId}`}>New rental invoice</Link></Button>
                    </div>
                </div>

                <section aria-labelledby="on-rent" className="rounded-lg border bg-card">
                    <h3 id="on-rent" className="p-4 text-base font-semibold">On rent now</h3>
                    {c.onRent.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">Nothing on rent with this customer.</p> : (
                        <div className="overflow-x-auto border-t">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Unit</TableHead>
                                        <TableHead>Item</TableHead>
                                        <TableHead>Out since</TableHead>
                                        <TableHead>Paid until</TableHead>
                                        <TableHead>Rental invoice</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {c.onRent.map((u) => {
                                        const s = hireState(u.paidUntil, c.today)
                                        return (
                                            <TableRow key={u.hireId}>
                                                <TableCell className="whitespace-nowrap">{u.serialNumber ? `S/N ${u.serialNumber}` : u.assetCode}</TableCell>
                                                <TableCell>{u.name}</TableCell>
                                                <TableCell className="whitespace-nowrap tabular-nums">{formatDocDate(u.outDate)}</TableCell>
                                                <TableCell className={cn("whitespace-nowrap tabular-nums", s === "overdue" && "text-danger", s === "due" && "text-warning")}>
                                                    {formatDocDate(u.paidUntil)}{s === "overdue" ? " (overdue)" : s === "due" ? " (due back soon)" : ""}
                                                </TableCell>
                                                <TableCell className="whitespace-nowrap">
                                                    {u.invoiceId ? <Link className="font-mono text-sm underline underline-offset-2" href={`/sales/rental/invoices/${u.invoiceId}`}>{u.invoiceNumber}</Link> : "—"}
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </section>

                <section aria-labelledby="rental-invoices" className="rounded-lg border bg-card">
                    <h3 id="rental-invoices" className="p-4 text-base font-semibold">Rental invoices</h3>
                    {c.invoices.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">No rental invoices yet.</p> : (
                        <div className="overflow-x-auto border-t">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Invoice</TableHead>
                                        <TableHead>Date</TableHead>
                                        <TableHead>Period</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead className="text-right">Total</TableHead>
                                        <TableHead className="text-right">Balance due</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {c.invoices.map((i) => (
                                        <TableRow key={i.id}>
                                            <TableCell className="whitespace-nowrap">
                                                <Link className="font-mono text-sm underline underline-offset-2" href={`/sales/rental/invoices/${i.id}`}>{i.number}</Link>
                                                {i.kind === "RENTAL_CHARGES" && <span className="ml-2 text-xs text-muted-foreground">Charges</span>}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap tabular-nums">{formatDocDate(i.date)}</TableCell>
                                            <TableCell className="whitespace-nowrap tabular-nums">{i.from && i.to ? `${formatDocDate(i.from)} – ${formatDocDate(i.to)}` : "—"}</TableCell>
                                            <TableCell><StatusPill label={INVOICE_STATUS[i.status as keyof typeof INVOICE_STATUS]?.label ?? i.status} tone={INVOICE_TONE[i.status as keyof typeof INVOICE_TONE] ?? "muted"} /></TableCell>
                                            <TableCell className="whitespace-nowrap text-right tabular-nums">{formatMoney(i.total, i.currency)}</TableCell>
                                            <TableCell className="whitespace-nowrap text-right tabular-nums">{i.balance > 0 ? formatMoney(i.balance, i.currency) : "—"}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </section>

                {c.returned.length > 0 && (
                    <section aria-labelledby="returned" className="rounded-lg border bg-card">
                        <h3 id="returned" className="p-4 text-base font-semibold">Returned or bought</h3>
                        <div className="overflow-x-auto border-t">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Unit</TableHead>
                                        <TableHead>Item</TableHead>
                                        <TableHead>Out</TableHead>
                                        <TableHead>Back</TableHead>
                                        <TableHead>Note</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {c.returned.map((h) => (
                                        <TableRow key={h.hireId}>
                                            <TableCell className="whitespace-nowrap">{h.label}</TableCell>
                                            <TableCell>{h.name}</TableCell>
                                            <TableCell className="whitespace-nowrap tabular-nums">{formatDocDate(h.outDate)}</TableCell>
                                            <TableCell className="whitespace-nowrap tabular-nums">{formatDocDate(h.returnedAt)}</TableCell>
                                            <TableCell className="text-muted-foreground">{h.note}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </section>
                )}
            </div>
        </DocumentWorkspace>
    )
}
