"use client"

import { AttachmentsCard } from "@/components/documents/attachments-card"
import { useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Ban, CheckCircle2, Download, FileText, MoreHorizontal, Package, Pencil, Send, Trash2, Truck } from "lucide-react"
import { toast } from "sonner"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { convertOrderToInvoice, deleteOrder, sendOrderEmail, setOrderStatus, type SalesOrderStatus } from "@/app/actions/sales/orders"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { InvoiceTemplateRenderer } from "@/components/invoices/templates/invoice-template-renderer"
import { RequireRole } from "@/components/auth/role-context"
import { StatusPill } from "@/components/documents/status-pill"
import { confirmAction } from "@/components/confirm-dialog"
import { unwrap } from "@/lib/action-result"
import { cn, formatCurrency } from "@/lib/utils"
import { formatDocDate } from "../../invoices/invoice-status"
import { ORDER_STATUS, daysLate } from "../order-status"

/** The next step in an order's life, offered in the More menu */
const NEXT_STATUS: { status: SalesOrderStatus; label: string; done: string; icon: typeof CheckCircle2; from: SalesOrderStatus[] }[] = [
    { status: "CONFIRMED", label: "Mark as confirmed", done: "Marked as confirmed", icon: CheckCircle2, from: ["DRAFT"] },
    { status: "PROCESSING", label: "Mark as processing", done: "Marked as processing", icon: Package, from: ["DRAFT", "CONFIRMED"] },
    { status: "SHIPPED", label: "Mark as shipped", done: "Marked as shipped", icon: Truck, from: ["CONFIRMED", "PROCESSING"] },
    { status: "DELIVERED", label: "Mark as delivered", done: "Marked as delivered", icon: CheckCircle2, from: ["CONFIRMED", "PROCESSING", "SHIPPED"] },
]

/** One sales order: what it is, what you can do with it, and the order as the customer sees it */
export default function OrderDetailsClient({ order, invoice, listQuery }: { order: InvoiceDB; invoice: { id: string; invoiceNumber: string } | null; listQuery: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const status = ORDER_STATUS[order.status] ?? ORDER_STATUS.DRAFT
    const late = daysLate(order.valid_until, order.status)
    const isDraft = order.status === "DRAFT"
    const isCancelled = order.status === "CANCELLED"
    const back = `/sales/orders${listQuery ? `?${listQuery}` : ""}`

    const run = (fn: () => Promise<void>) => start(async () => {
        try {
            await fn()
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Something went wrong")
        }
    })

    const send = () => run(async () => {
        const { to } = unwrap(await sendOrderEmail(order.id))
        toast.success(`Order confirmation emailed to ${to}`)
        router.refresh()
    })
    const mark = (next: SalesOrderStatus, done: string) => run(async () => {
        unwrap(await setOrderStatus(order.id, next))
        toast.success(done)
        router.refresh()
    })
    // Ask first, outside the transition: a dialog opened inside one would wait for it to finish
    const toInvoice = async () => {
        if (!(await confirmAction({ title: "Convert to invoice", description: "A draft invoice is made from this order's items. It reaches the customer's statement and your books when you send it.", confirmLabel: "Create invoice" }))) return
        run(async () => {
            const { invoiceId, error } = await convertOrderToInvoice(order.id)
            if (error || !invoiceId) throw new Error(error || "Couldn't create the invoice")
            toast.success("Draft invoice created")
            router.push(`/sales/invoices/${invoiceId}`)
        })
    }
    const cancel = async () => {
        if (!(await confirmAction({ title: "Cancel order", description: `Order ${order.invoice_number} is marked cancelled. You can't invoice a cancelled order.`, confirmLabel: "Cancel order", destructive: true }))) return
        mark("CANCELLED", "Order cancelled")
    }
    const remove = async () => {
        if (!(await confirmAction({ title: "Delete order", description: `Order ${order.invoice_number} is deleted for good.`, confirmLabel: "Delete", destructive: true }))) return
        run(async () => {
            const { error } = await deleteOrder(order.id)
            if (error) throw new Error(error)
            toast.success("Order deleted")
            router.push(back)
        })
    }

    const nextSteps = NEXT_STATUS.filter((s) => s.from.includes(order.status as SalesOrderStatus))

    return (
        <div className="space-y-4 pb-12">
            <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                        <Button asChild variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Back to sales orders">
                            <Link href={back}><ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link>
                        </Button>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-xl font-semibold tracking-tight">{order.invoice_number}</h2>
                                <StatusPill label={status.label} tone={status.tone} />
                            </div>
                            <p className="mt-0.5 truncate text-sm text-muted-foreground">
                                {order.customer_name}{order.customer_email ? ` · ${order.customer_email}` : ""}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="outline" disabled={pending || !order.customer_email || isCancelled} onClick={send}
                            title={order.customer_email ? `Email to ${order.customer_email}` : "Add the customer's email first"}>
                            <Send className="mr-1.5 h-4 w-4" aria-hidden="true" /> Send
                        </Button>
                        <Button asChild size="sm" variant="outline">
                            <a href={`/api/orders/${order.id}/pdf`} target="_blank" rel="noreferrer"><Download className="mr-1.5 h-4 w-4" aria-hidden="true" /> PDF</a>
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => router.push(`/sales/orders/${order.id}/edit`)}>
                            <Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" /> Edit
                        </Button>
                        {invoice ? (
                            <Button asChild size="sm" variant="outline">
                                <Link href={`/sales/invoices/${invoice.id}`}><FileText className="mr-1.5 h-4 w-4" aria-hidden="true" /> {invoice.invoiceNumber}</Link>
                            </Button>
                        ) : (
                            <Button size="sm" disabled={pending || isCancelled} onClick={toInvoice}>
                                <FileText className="mr-1.5 h-4 w-4" aria-hidden="true" /> Convert to invoice
                            </Button>
                        )}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button size="sm" variant="outline" aria-label="More actions"><MoreHorizontal className="h-4 w-4" aria-hidden="true" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                {nextSteps.map((s) => (
                                    <DropdownMenuItem key={s.status} disabled={pending} onClick={() => mark(s.status, s.done)}>
                                        <s.icon className="mr-2 h-4 w-4" aria-hidden="true" /> {s.label}
                                    </DropdownMenuItem>
                                ))}
                                {!isCancelled && !invoice ? (
                                    <DropdownMenuItem disabled={pending} onClick={cancel}><Ban className="mr-2 h-4 w-4" aria-hidden="true" /> Cancel order</DropdownMenuItem>
                                ) : null}
                                <RequireRole min="MANAGER">
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={remove} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" aria-hidden="true" /> Delete order</DropdownMenuItem>
                                </RequireRole>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-muted-foreground">Total</dt><dd className="text-base font-semibold tabular-nums">{formatCurrency(Number(order.total || 0), order.currency_code)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Order date</dt><dd className="text-base font-semibold">{formatDocDate(order.invoice_date)}</dd></div>
                    <div>
                        <dt className="text-xs text-muted-foreground">Expected date</dt>
                        <dd className={cn("text-base font-semibold", late > 0 && "text-amber-700 dark:text-amber-400")}>
                            {formatDocDate(order.valid_until)}{late > 0 ? <span className="ml-1 text-xs font-medium">({late} day{late === 1 ? "" : "s"} late)</span> : null}
                        </dd>
                    </div>
                    <div><dt className="text-xs text-muted-foreground">Invoice</dt><dd className="text-base font-semibold">{invoice ? <Link className="text-primary underline-offset-4 hover:underline" href={`/sales/invoices/${invoice.id}`}>{invoice.invoiceNumber}</Link> : "Not invoiced yet"}</dd></div>
                </dl>
                {order.salesperson_name && <p className="text-xs text-muted-foreground">Salesperson: <span className="font-medium text-foreground">{order.salesperson_name}</span></p>}
            </div>

            {/* What's next */}
            {!isCancelled && !invoice ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                    <p>
                        <span className="font-semibold">What&apos;s next? </span>
                        {isDraft ? "Confirm the order with your customer: send the confirmation, or mark it confirmed." : "When the goods or services are ready, turn the order into an invoice."}
                    </p>
                    <div className="flex gap-2">
                        {isDraft ? (
                            <>
                                <Button size="sm" disabled={pending || !order.customer_email} onClick={send}>Send confirmation</Button>
                                <Button size="sm" variant="outline" disabled={pending} onClick={() => mark("CONFIRMED", "Marked as confirmed")}>Mark as confirmed</Button>
                            </>
                        ) : (
                            <Button size="sm" disabled={pending} onClick={toInvoice}>Convert to invoice</Button>
                        )}
                    </div>
                </div>
            ) : null}

            <AttachmentsCard kind="ORDER" docId={order.id} />

            <div className="overflow-x-auto rounded-lg border bg-muted/30 p-3 sm:p-6" tabIndex={0} role="region" aria-label="Sales order preview">
                <InvoiceTemplateRenderer invoice={order} templateId="CLASSIC" />
            </div>
        </div>
    )
}
