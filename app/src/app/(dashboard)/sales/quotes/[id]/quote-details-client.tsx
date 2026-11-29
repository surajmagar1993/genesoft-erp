"use client"

import { useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, CheckCircle2, Download, FileText, MoreHorizontal, Pencil, Send, ShoppingCart, Trash2, XCircle } from "lucide-react"
import { toast } from "sonner"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { convertQuoteToInvoice, deleteQuote, sendQuoteEmail, setQuoteStatus, type QuoteStatus } from "@/app/actions/sales/quotes"
import { convertQuoteToOrder } from "@/app/actions/sales/orders"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { InvoiceTemplateRenderer } from "@/components/invoices/templates/invoice-template-renderer"
import { RequireRole } from "@/components/auth/role-context"
import { confirmAction } from "@/components/confirm-dialog"
import { unwrap } from "@/lib/action-result"
import { cn, formatCurrency } from "@/lib/utils"
import { formatDocDate } from "../../invoices/invoice-status"
import { QUOTE_STATUS, daysPastValidity } from "../quote-status"

const TONE_PILL: Record<string, string> = {
    muted: "border-border text-muted-foreground",
    info: "border-sky-600/40 text-sky-700 dark:text-sky-400",
    success: "border-emerald-600/40 text-emerald-700 dark:text-emerald-400",
    warning: "border-amber-600/40 text-amber-700 dark:text-amber-400",
    danger: "border-red-600/40 text-red-700 dark:text-red-400",
}

/** One quote: what it is, what you can do with it, and the quotation as the customer sees it */
export default function QuoteDetailsClient({ quote, listQuery }: { quote: InvoiceDB; listQuery: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const status = QUOTE_STATUS[quote.status] ?? QUOTE_STATUS.DRAFT
    const late = daysPastValidity(quote.valid_until, quote.status)
    const isDraft = quote.status === "DRAFT"
    const isOpen = quote.status === "DRAFT" || quote.status === "SENT"
    const back = `/sales/quotes${listQuery ? `?${listQuery}` : ""}`

    const run = (fn: () => Promise<void>) => start(async () => {
        try {
            await fn()
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Something went wrong")
        }
    })

    const send = () => run(async () => {
        const { to } = unwrap(await sendQuoteEmail(quote.id))
        toast.success(`Quotation emailed to ${to}`)
        router.refresh()
    })
    const mark = (next: QuoteStatus, done: string) => run(async () => {
        unwrap(await setQuoteStatus(quote.id, next))
        toast.success(done)
        router.refresh()
    })
    // Ask first, outside the transition: a dialog opened inside one would wait for it to finish
    const toInvoice = async () => {
        if (!(await confirmAction({ title: "Convert to invoice", description: "A draft invoice is made from this quote's items (it carries the quotation number), and the quote is marked accepted.", confirmLabel: "Create invoice" }))) return
        run(async () => {
        const { invoiceId } = unwrap(await convertQuoteToInvoice(quote.id))
        toast.success("Draft invoice created")
        router.push(`/sales/invoices/${invoiceId}`)
        })
    }
    const toOrder = () => run(async () => {
        const { orderId, error } = await convertQuoteToOrder(quote.id)
        if (error || !orderId) throw new Error(error || "Couldn't create the order")
        toast.success("Sales order created")
        router.push(`/sales/orders/${orderId}/edit`)
    })
    const remove = async () => {
        if (!(await confirmAction({ title: "Delete quote", description: `Quote ${quote.invoice_number} is deleted for good.`, confirmLabel: "Delete", destructive: true }))) return
        run(async () => {
        const { error } = await deleteQuote(quote.id)
        if (error) throw new Error(error)
        toast.success("Quote deleted")
        router.push(back)
        })
    }

    return (
        <div className="space-y-4 pb-12">
            <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                        <Button asChild variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Back to quotes">
                            <Link href={back}><ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link>
                        </Button>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-xl font-semibold tracking-tight">{quote.invoice_number}</h2>
                                <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide", TONE_PILL[late ? "warning" : status.tone])}>
                                    {late ? "Expired" : status.label}
                                </span>
                            </div>
                            <p className="mt-0.5 truncate text-sm text-muted-foreground">
                                {quote.customer_name}{quote.customer_email ? ` · ${quote.customer_email}` : ""}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="outline" disabled={pending || !quote.customer_email} onClick={send}
                            title={quote.customer_email ? `Email to ${quote.customer_email}` : "Add the customer's email first"}>
                            <Send className="mr-1.5 h-4 w-4" aria-hidden="true" /> Send
                        </Button>
                        <Button asChild size="sm" variant="outline">
                            <a href={`/api/quotes/${quote.id}/pdf`} target="_blank" rel="noreferrer"><Download className="mr-1.5 h-4 w-4" aria-hidden="true" /> PDF</a>
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => router.push(`/sales/quotes/${quote.id}/edit`)}>
                            <Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" /> Edit
                        </Button>
                        <Button size="sm" disabled={pending} onClick={toInvoice}>
                            <FileText className="mr-1.5 h-4 w-4" aria-hidden="true" /> Convert to invoice
                        </Button>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button size="sm" variant="outline" aria-label="More actions"><MoreHorizontal className="h-4 w-4" aria-hidden="true" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={toOrder} disabled={pending}><ShoppingCart className="mr-2 h-4 w-4" aria-hidden="true" /> Convert to sales order</DropdownMenuItem>
                                {isDraft && <DropdownMenuItem onClick={() => mark("SENT", "Marked as sent")}><Send className="mr-2 h-4 w-4" aria-hidden="true" /> Mark as sent</DropdownMenuItem>}
                                {quote.status !== "ACCEPTED" && <DropdownMenuItem onClick={() => mark("ACCEPTED", "Marked as accepted")}><CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" /> Mark as accepted</DropdownMenuItem>}
                                {quote.status !== "REJECTED" && <DropdownMenuItem onClick={() => mark("REJECTED", "Marked as declined")}><XCircle className="mr-2 h-4 w-4" aria-hidden="true" /> Mark as declined</DropdownMenuItem>}
                                <RequireRole min="MANAGER">
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={remove} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" aria-hidden="true" /> Delete quote</DropdownMenuItem>
                                </RequireRole>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-muted-foreground">Total</dt><dd className="text-base font-semibold tabular-nums">{formatCurrency(Number(quote.total || 0), quote.currency_code)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Quote date</dt><dd className="text-base font-semibold">{formatDocDate(quote.invoice_date)}</dd></div>
                    <div>
                        <dt className="text-xs text-muted-foreground">Valid until</dt>
                        <dd className={cn("text-base font-semibold", late && "text-amber-700 dark:text-amber-400")}>{formatDocDate(quote.valid_until)}{late > 0 && <span className="ml-1 text-xs font-medium">(ended)</span>}</dd>
                    </div>
                    <div><dt className="text-xs text-muted-foreground">Reference</dt><dd className="text-base font-semibold">{quote.reference || "—"}</dd></div>
                </dl>
            </div>

            {/* What's next: a draft hasn't reached the customer yet */}
            {isOpen && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                    <p>
                        <span className="font-semibold">What&apos;s next? </span>
                        {isDraft ? "Send the quotation to your customer, or mark it as sent if you shared it another way." : "When your customer agrees, turn it into an invoice or a sales order."}
                    </p>
                    <div className="flex gap-2">
                        {isDraft ? (
                            <>
                                <Button size="sm" disabled={pending || !quote.customer_email} onClick={send}>Send quotation</Button>
                                <Button size="sm" variant="outline" disabled={pending} onClick={() => mark("SENT", "Marked as sent")}>Mark as sent</Button>
                            </>
                        ) : (
                            <>
                                <Button size="sm" disabled={pending} onClick={toInvoice}>Convert to invoice</Button>
                                <Button size="sm" variant="outline" disabled={pending} onClick={() => mark("ACCEPTED", "Marked as accepted")}>Mark as accepted</Button>
                            </>
                        )}
                    </div>
                </div>
            )}

            <div className="overflow-x-auto rounded-lg border bg-muted/30 p-3 sm:p-6">
                <InvoiceTemplateRenderer invoice={quote} templateId="CLASSIC" />
            </div>
        </div>
    )
}
