"use client"

import { useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, FileText, Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteProduct, type ProductDetail, type ProductMovementLine } from "@/app/actions/sales/products"
import { StatusPill } from "@/components/documents/status-pill"
import { RequireRole } from "@/components/auth/role-context"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { stockLevel } from "@/lib/low-stock"
import { cn, formatCurrency } from "@/lib/utils"
import { formatDocDate } from "../../invoices/invoice-status"
import type { ItemSerials } from "@/app/actions/serials"
import { ItemStock, ServiceStock } from "./item-stock"

interface Props {
    detail: ProductDetail
    /** India shows HSN/SAC; elsewhere it's an item code */
    isIndia: boolean
    taxLabel: string
    listQuery: string
    /** Stock section (goods only) */
    serials: ItemSerials | null
}

/** One item: its prices, stock in each warehouse, and where it was sold and bought */
export default function ProductDetailsClient({ detail, isIndia, taxLabel, listQuery, serials }: Props) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const { product: p, stock } = detail
    const goods = p.type === "PRODUCT"
    const qty = Number(p.stock_qty || 0)
    const level = stockLevel(qty, detail.reorderPoint)
    const back = `/sales/products${listQuery ? `?${listQuery}` : ""}`
    const money = (n: number, currency = p.currency) => formatCurrency(n, currency)

    // Ask first, outside the transition: a dialog opened inside one would wait for it to finish
    const remove = async () => {
        if (!(await confirmAction({ title: "Delete item", description: `${p.name} is deleted for good. An item used on invoices, orders or stock records can't be deleted; mark it inactive instead.`, confirmLabel: "Delete", destructive: true }))) return
        start(async () => {
            const { error } = await deleteProduct(p.id)
            if (error) toast.error(error)
            else {
                toast.success("Item deleted")
                router.push(back)
            }
        })
    }

    const details: [string, string | null | undefined][] = [
        [isIndia ? (goods ? "HSN code" : "SAC code") : "Item code", p.hsn_sac_code],
        ["SKU", p.sku],
        ["Unit", p.unit],
        ["Category", p.category],
        ["Brand", p.brand],
        ["Model", p.model_no],
        [`${taxLabel} rate`, `${detail.taxRate}%`],
    ]

    return (
        <div className="space-y-4 pb-12">
            <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                        <Button asChild variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Back to items">
                            <Link href={back}><ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link>
                        </Button>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-xl font-semibold tracking-tight">{p.name}</h2>
                                <StatusPill label={goods ? "Goods" : "Service"} tone={goods ? "info" : "muted"} />
                                {p.is_active ? null : <StatusPill label="Inactive" tone="warning" />}
                            </div>
                            {p.description ? <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{p.description}</p> : null}
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <RequireRole min="MANAGER">
                            <Button size="sm" variant="outline" disabled={pending} onClick={remove} className="text-destructive hover:bg-destructive/10">
                                <Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Delete
                            </Button>
                        </RequireRole>
                        {/* Editing and invoicing need edit access (updateProduct, createInvoice) */}
                        <RequireRole min="USER">
                            <Button size="sm" variant="outline" onClick={() => router.push(`/sales/products/${p.id}/edit`)}>
                                <Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" /> Edit
                            </Button>
                            <Button asChild size="sm"><Link href="/sales/invoices/new"><FileText className="mr-1.5 h-4 w-4" aria-hidden="true" /> New invoice</Link></Button>
                        </RequireRole>
                    </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-muted-foreground">Selling price</dt><dd className="text-base font-semibold tabular-nums">{money(Number(p.unit_price || 0))}{p.unit ? <span className="text-xs font-normal text-muted-foreground"> / {p.unit}</span> : null}</dd></div>
                    <div hidden={!detail.purchases}>
                        <dt className="text-xs text-muted-foreground">Last purchase price</dt>
                        <dd className="text-base font-semibold tabular-nums">{detail.lastPurchasePrice ? money(detail.lastPurchasePrice.amount, detail.lastPurchasePrice.currency) : <span className="text-sm font-normal text-muted-foreground">Not bought yet</span>}</dd>
                    </div>
                    <div>
                        <dt className="text-xs text-muted-foreground">Stock on hand</dt>
                        <dd className={cn("text-base font-semibold tabular-nums", goods && level === "OUT_OF_STOCK" && "text-danger", goods && level === "LOW_STOCK" && "text-warning")}>
                            {goods ? `${qty} ${p.unit || ""}` : <span className="text-sm font-normal text-muted-foreground">Not tracked (service)</span>}
                        </dd>
                    </div>
                    <div><dt className="text-xs text-muted-foreground">Units sold</dt><dd className="text-base font-semibold tabular-nums">{detail.unitsSold}</dd></div>
                </dl>
            </div>

            <div className="grid items-start gap-4 xl:grid-cols-2">
                <section aria-labelledby="item-details" className="rounded-lg border bg-card p-4">
                    <h3 id="item-details" className="mb-3 text-base font-semibold">Details</h3>
                    <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm sm:grid-cols-[7rem_minmax(0,1fr)_7rem_minmax(0,1fr)]">
                        {details.map(([k, v]) => (
                            <div key={k} className="contents">
                                <dt className="text-muted-foreground">{k}</dt>
                                <dd className="min-w-0 break-words">{v || <span className="text-muted-foreground">—</span>}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
                {goods ? (
                    <section aria-labelledby="item-stock" className="rounded-lg border bg-card">
                        <h3 id="item-stock" className="px-4 py-3 text-base font-semibold">Stock by warehouse</h3>
                        {stock.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">No stock recorded in a warehouse yet.</p> : (
                            <Table>
                                <TableHeader><TableRow><TableHead>Warehouse</TableHead><TableHead className="text-right">On hand</TableHead></TableRow></TableHeader>
                                <TableBody>
                                    {stock.map((s) => (
                                        <TableRow key={s.warehouseId}>
                                            <TableCell>{s.name} <span className="text-xs text-muted-foreground">({s.code})</span></TableCell>
                                            <TableCell className="text-right tabular-nums">{s.quantity}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                    </section>
                ) : null}
            </div>

            {goods && serials ? <ItemStock productId={p.id} name={p.name} unit={p.unit || ""} data={serials} /> : null}
            {!goods ? <ServiceStock productId={p.id} name={p.name} /> : null}

            <Movements title="Sold on invoices" empty="Not on any issued invoice yet." partyLabel="Customer" lines={detail.sales} href={(id) => `/sales/invoices/${id}`} />
            {/* Hidden without Finance or Purchase access (null from the server) */}
            {detail.purchases ? <Movements title="Bought on bills" empty="Not on any supplier bill yet." partyLabel="Supplier" lines={detail.purchases} href={(id) => `/finance/bills/${id}`} /> : null}
        </div>
    )
}

/** Where the item was sold or bought: newest 20 lines */
function Movements({ title, empty, partyLabel, lines, href }: { title: string; empty: string; partyLabel: string; lines: ProductMovementLine[]; href: (id: string) => string }) {
    const id = `item-${title.toLowerCase().replace(/\s+/g, "-")}`
    return (
        <section aria-labelledby={id} className="rounded-lg border bg-card">
            <h3 id={id} className="px-4 py-3 text-base font-semibold">{title}</h3>
            {lines.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">{empty}</p> : (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Document</TableHead>
                            <TableHead>{partyLabel}</TableHead>
                            <TableHead className="text-right">Qty</TableHead>
                            <TableHead className="text-right">Price</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {lines.map((l, i) => (
                            <TableRow key={`${l.documentId}-${i}`}>
                                <TableCell>{formatDocDate(l.date)}</TableCell>
                                <TableCell><Link href={href(l.documentId)} className="font-medium text-primary underline-offset-4 hover:underline">{l.number}</Link></TableCell>
                                <TableCell>{l.party}</TableCell>
                                <TableCell className="text-right tabular-nums">{l.quantity}</TableCell>
                                <TableCell className="text-right tabular-nums">{formatCurrency(l.unitPrice, l.currency)}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
        </section>
    )
}
