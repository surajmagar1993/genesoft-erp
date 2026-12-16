"use client"
import { AttachmentsCard } from "@/components/documents/attachments-card"
import { confirmAction } from "@/components/confirm-dialog"
import { localeForCurrency, errorMessage } from "@/lib/utils"
import { COMPLIANCE_MODULES_ENABLED } from "@/lib/features"

import { useState, useTransition, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Download, CreditCard, Pencil, Trash2, ArrowRightLeft, ShieldCheck, Truck, Palette, Send, MoreHorizontal, FileMinus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"

import { InvoiceDB, InvoiceTemplateId, deleteInvoice, convertProformaToInvoice, sendInvoiceEmail, markInvoicesSent } from "@/app/actions/sales/invoices"
import { unwrap } from "@/lib/action-result"
import { PaymentDB, createPayment, deletePayment, CreatePaymentPayload, PaymentMethod } from "@/app/actions/finance/payments"
import { InvoiceTemplateDialog } from "@/components/invoices/invoice-template-dialog"
import { INVOICE_TEMPLATES } from "@/components/invoices/templates/invoice-templates"
import { InvoiceTemplateRenderer } from "@/components/invoices/templates/invoice-template-renderer"
import { roundMoney } from "@/lib/gst-engine"
import { INVOICE_STATUS } from "../invoice-status"
import { RequireRole } from "@/components/auth/role-context"
import { toast } from "sonner"

const formatCurrency = (amount: number, currency: string = "INR") =>
    new Intl.NumberFormat(localeForCurrency(currency), { style: "currency", currency }).format(amount)

// Document dates are stored at midnight UTC: show that date for every viewer (no day shift, same on server and browser)
const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return "—"
    return new Date(dateStr).toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" })
}


interface Props {
    invoice: InvoiceDB & { contact_id?: string }
    payments: PaymentDB[]
    /** The list's filters, kept when going back on a phone */
    listQuery?: string
    /** The list this invoice is opened from (rental invoices have their own) */
    basePath?: string
    /** Shown under the header: a rental invoice's units */
    rental?: ReactNode
}

export default function InvoiceDetailsClient({ invoice, payments: initialPayments, listQuery = "", basePath = "/sales/invoices", rental }: Props) {
    // Rental invoices are changed in Rentals: no edit, and only a draft can be deleted (an issued one is cancelled there)
    const isRental = !!invoice.kind && invoice.kind !== "STANDARD"
    const router = useRouter()
    // Straight from the server: router.refresh() after a payment brings the new list
    const payments = initialPayments
    const [isPending, startTransition] = useTransition()

    // Invoice presentation template state
    const [openTemplateModal, setOpenTemplateModal] = useState(false)
    const [currentTemplate, setCurrentTemplate] = useState<InvoiceTemplateId>(
        invoice.template_id || "CLASSIC"
    )

    // The saved total (discount before tax, worked out on the server), never a browser recount
    const totalInvoiceAmount = Number(invoice.total || 0)
    const totalPaid = roundMoney(payments.reduce((acc, p) => acc + Number(p.amount), 0))
    const balanceDue = Math.max(0, roundMoney(totalInvoiceAmount - totalPaid))

    const ewayBillNo = invoice.eway_bill_no

    // PAYMENT FORM MODAL STATE
    const [openPaymentModal, setOpenPaymentModal] = useState(false)
    const [paymentFormsState, setPaymentFormsState] = useState<CreatePaymentPayload>({
        invoice_id: invoice.id,
        contact_id: invoice.contact_id || "", 
        amount: balanceDue,
        payment_date: new Date().toISOString().split('T')[0],
        payment_method: "BANK_TRANSFER",
        reference: "",
        notes: "",
        currency_code: invoice.currency_code || "INR"
    })

    // Each time the dialog opens it proposes what is still due today
    const openPaymentDialog = () => {
        setPaymentFormsState((s: CreatePaymentPayload) => ({ ...s, amount: balanceDue, payment_date: new Date().toISOString().split("T")[0] }))
        setOpenPaymentModal(true)
    }

    const handleRecordPayment = async (e: React.FormEvent) => {
        e.preventDefault()
        startTransition(async () => {
            const { error } = await createPayment({
                ...paymentFormsState, 
                amount: Number(paymentFormsState.amount)
            })
            if (error) {
                toast.error(`Error recording payment: ${error}`)
            } else {
                setOpenPaymentModal(false)
                // Reload page to re-fetch Server side properly
                router.refresh()
            }
        })
    }

    const handleDeletePayment = (paymentId: string) => {
        startTransition(async () => {
            const { error } = await deletePayment(paymentId)
            if (error) {
                toast.error(`Error deleting payment: ${error}`)
            } else {
                router.refresh()
            }
        })
    }

    const handleDeleteInvoice = async () => {
        if (!(await confirmAction("Are you sure you want to delete this invoice?"))) return
        startTransition(async () => {
            const { error } = await deleteInvoice(invoice.id)
            if (!error) {
                router.push(`${basePath}${listQuery ? `?${listQuery}` : ""}`)
            } else {
                toast.error(`Failed to delete invoice: ${error}`)
            }
        })
    }

    const handleSendEmail = () => {
        startTransition(async () => {
            const { error } = await sendInvoiceEmail(invoice.id)
            if (error) toast.error(error)
            else {
                toast.success(`Invoice sent to ${invoice.customer_email || "the customer"}`)
                router.refresh()
            }
        })
    }

    const handleMarkSent = async () => {
        if (!(await confirmAction(invoice.type === "PROFORMA"
            ? "Mark this proforma as sent? No email goes out. A proforma isn't added to the customer's statement or your books."
            : "Mark this invoice as sent? No email goes out: it is added to the customer's statement and to your books."))) return
        startTransition(async () => {
            try {
                const res = unwrap(await markInvoicesSent([invoice.id]))
                if (res.done) {
                    toast.success(`${invoice.invoice_number} marked as sent`)
                    router.refresh()
                } else toast.error(res.problems[0] ?? "This invoice is no longer a draft.")
            } catch (err) {
                toast.error(errorMessage(err))
            }
        })
    }

    const handleConvertToInvoice = async () => {
        if (!(await confirmAction(`Convert Proforma Invoice ${invoice.invoice_number} to a tax invoice? This will generate the next official INV- sequence number.`))) {
            return
        }
        startTransition(async () => {
            const res = await convertProformaToInvoice(invoice.id)
            if (res.success) {
                toast.success(`Converted to tax invoice ${res.newInvoiceNumber}`)
                router.refresh()
            } else {
                toast.error(`Conversion failed: ${res.error}`)
            }
        })
    }

    const status = INVOICE_STATUS[invoice.status] ?? INVOICE_STATUS.DRAFT
    const money = (n: number) => formatCurrency(n, invoice.currency_code)
    const isOverdue = !["PAID", "CANCELLED", "DRAFT"].includes(invoice.status) && !!invoice.valid_until && new Date(invoice.valid_until) < new Date(new Date().toDateString())

    return (
        <div className="space-y-4 pb-12">
            {/* ── Header: what it is, and what you can do with it ── */}
            <div className="rounded-lg border bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                        <Button asChild variant="ghost" size="icon" className="lg:hidden shrink-0" aria-label="Back to invoices">
                            <Link href={`${basePath}${listQuery ? `?${listQuery}` : ""}`}><ArrowLeft className="h-4 w-4" /></Link>
                        </Button>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-2xl font-semibold tracking-tight">{invoice.invoice_number}</h2>
                                <Badge variant={status.variant}>{status.label}</Badge>
                                {invoice.type === "PROFORMA" && (
                                    <Badge variant="outline" className="border-warning/50 text-warning">Proforma</Badge>
                                )}
                                {isRental && <Badge variant="outline">{invoice.kind === "RENTAL_CHARGES" ? "Rental charges" : "Rental"}</Badge>}
                            </div>
                            {invoice.kind === "RENTAL" && invoice.rental_from && invoice.rental_to && (
                                <p className="mt-0.5 text-sm">Rental period {formatDate(invoice.rental_from)} – {formatDate(invoice.rental_to)}</p>
                            )}
                            <p className="mt-0.5 truncate text-sm text-muted-foreground">
                                {invoice.customer_name}{invoice.customer_email ? ` · ${invoice.customer_email}` : ""}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" disabled={balanceDue <= 0 || isPending} onClick={openPaymentDialog}>
                            <CreditCard className="mr-1.5 h-4 w-4" /> Record payment
                        </Button>
                        <Button size="sm" variant="outline" disabled={isPending || !invoice.customer_email} onClick={handleSendEmail}
                            title={invoice.customer_email ? `Email to ${invoice.customer_email}` : "Add the customer's email first"}>
                            <Send className="mr-1.5 h-4 w-4" /> Send
                        </Button>
                        <Button asChild size="sm" variant="outline">
                            <a href={`/api/invoices/${invoice.id}/pdf?template=${currentTemplate.toLowerCase()}`} target="_blank" rel="noreferrer">
                                <Download className="mr-1.5 h-4 w-4" /> PDF
                            </a>
                        </Button>
                        {!isRental && (
                            <Button size="sm" variant="outline" onClick={() => router.push(`/sales/invoices/${invoice.id}/edit`)}>
                                <Pencil className="mr-1.5 h-4 w-4" /> Edit
                            </Button>
                        )}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button size="sm" variant="outline" aria-label="More actions"><MoreHorizontal className="h-4 w-4" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => setOpenTemplateModal(true)}>
                                    <Palette className="mr-2 h-4 w-4" /> Template: {INVOICE_TEMPLATES[currentTemplate]?.name || "Modern"}
                                </DropdownMenuItem>
                                {invoice.type === "PROFORMA" && (
                                    <DropdownMenuItem onClick={handleConvertToInvoice} disabled={isPending}>
                                        <ArrowRightLeft className="mr-2 h-4 w-4" /> Convert to tax invoice
                                    </DropdownMenuItem>
                                )}
                                {COMPLIANCE_MODULES_ENABLED && invoice.type === "TAX_INVOICE" && (
                                    <DropdownMenuItem onClick={() => router.push("/sales/eway-bills")}>
                                        <Truck className="mr-2 h-4 w-4" /> {ewayBillNo ? `E-way bill draft #${ewayBillNo}` : "Create e-way bill"}
                                    </DropdownMenuItem>
                                )}
                                {/* The credit note form takes issued tax invoices only (getCreditNotePreset); issuing one is for managers */}
                                {invoice.type !== "PROFORMA" && !["DRAFT", "CANCELLED"].includes(invoice.status) && (
                                    <RequireRole min="MANAGER">
                                        <DropdownMenuItem onClick={() => router.push(`/sales/credit-notes/new?invoiceId=${encodeURIComponent(invoice.id)}`)}>
                                            <FileMinus className="mr-2 h-4 w-4" /> Create credit note
                                        </DropdownMenuItem>
                                    </RequireRole>
                                )}
                                {(!isRental || invoice.status === "DRAFT") && (
                                    <RequireRole min="MANAGER">
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem onClick={handleDeleteInvoice} className="text-destructive focus:text-destructive">
                                            <Trash2 className="mr-2 h-4 w-4" /> Delete invoice
                                        </DropdownMenuItem>
                                    </RequireRole>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                {/* Amounts at a glance */}
                <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-muted-foreground">Total</dt><dd className="text-base font-semibold tabular-nums">{money(totalInvoiceAmount)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Paid</dt><dd className="text-base font-semibold tabular-nums text-success">{money(totalPaid)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Balance due</dt><dd className={`text-base font-semibold tabular-nums ${balanceDue > 0 ? "text-warning" : ""}`}>{money(balanceDue)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Due date</dt><dd className={`text-base font-semibold ${isOverdue ? "text-danger" : ""}`}>{formatDate(invoice.valid_until)}{isOverdue && <span className="ml-1 text-xs font-medium">(overdue)</span>}</dd></div>
                </dl>
                {invoice.salesperson_name && <p className="text-xs text-muted-foreground">Salesperson: <span className="font-medium text-foreground">{invoice.salesperson_name}</span></p>}
            </div>

            {rental}

            {/* What's next for a draft (Zoho Books style) */}
            {invoice.status === "DRAFT" && (
                <RequireRole min="USER">
                    <section aria-labelledby="next-step-heading" className="flex flex-col gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h3 id="next-step-heading" className="text-sm font-semibold">What&apos;s next?</h3>
                            <p className="text-sm text-muted-foreground">This invoice is a draft. Send it to your customer by email, or mark it as sent if you delivered it another way.</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button size="sm" disabled={isPending || !invoice.customer_email} onClick={handleSendEmail}
                                title={invoice.customer_email ? `Email to ${invoice.customer_email}` : "Add the customer's email first"}>
                                <Send className="mr-1.5 h-4 w-4" aria-hidden="true" /> Send invoice
                            </Button>
                            <Button size="sm" variant="outline" disabled={isPending} onClick={handleMarkSent}>Mark as sent</Button>
                        </div>
                    </section>
                </RequireRole>
            )}

            {/* Rule 138 E-Way Bill Requirement Notice */}
            {COMPLIANCE_MODULES_ENABLED && invoice.currency_code === "INR" && invoice.type === "TAX_INVOICE" && totalInvoiceAmount >= 50000 && !ewayBillNo && (
                <div className="p-3 rounded-lg border border-warning/30 bg-warning-tint flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-warning">
                    <div className="flex items-center gap-2">
                        <Truck className="h-4 w-4 shrink-0" />
                        <span><strong>Rule 138 Notice:</strong> Consignment value exceeds ₹50,000. Statutory Indian E-Way Bill is required before movement of goods.</span>
                    </div>
                    <Button size="sm" variant="outline" className="shrink-0" onClick={() => router.push("/sales/eway-bills")}>Create E-Way Bill</Button>
                </div>
            )}

            {Boolean(invoice.is_tax_exempt) && (
                <div className="p-3 rounded-lg border border-success/30 bg-success-tint flex items-center gap-2 text-xs text-success">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>
                        <strong>Tax exempt:</strong> supplied at 0% tax under{" "}
                        <span className="font-semibold">{invoice.tax_exemption_reason || "a statutory exemption"}</span>
                        {invoice.tax_exemption_certificate && <span className="font-mono ml-1">[{invoice.tax_exemption_certificate}]</span>}.
                    </span>
                </div>
            )}

            <AttachmentsCard kind="INVOICE" docId={invoice.id} />

            {/* ── The invoice itself, as the customer sees it ── */}
            <div className="rounded-lg border bg-muted/40 p-3 sm:p-6">
                <div className="mx-auto max-w-4xl overflow-x-auto" tabIndex={0} role="region" aria-label="Invoice preview">
                    <InvoiceTemplateRenderer invoice={invoice} templateId={currentTemplate} />
                </div>
            </div>

            {/* ── Payments ── */}
            <section aria-labelledby="payments-heading" className="rounded-lg border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                    <h3 id="payments-heading" className="text-base font-semibold">Payments</h3>
                    {balanceDue > 0 && (
                        <Button size="sm" variant="outline" onClick={openPaymentDialog} disabled={isPending}>
                            <CreditCard className="mr-1.5 h-4 w-4" /> Record payment
                        </Button>
                    )}
                </div>
                {payments.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">No payments recorded yet.</p>
                ) : (
                    <ul className="mt-3 divide-y rounded-md border">
                        {payments.map((p) => (
                            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                                <div className="min-w-0">
                                    <p className="font-medium">{formatDate(p.payment_date)} · {p.payment_method.replace(/_/g, " ").toLowerCase()}</p>
                                    {p.reference && <p className="truncate text-xs text-muted-foreground">Ref: {p.reference}</p>}
                                </div>
                                <div className="flex items-center gap-1">
                                    <span className="font-semibold tabular-nums text-success">{money(Number(p.amount))}</span>
                                    <RequireRole min="MANAGER">
                                        <Button
                                            variant="ghost"
 size="icon-sm"
                                            disabled={isPending}
                                            aria-label={`Delete payment of ${money(Number(p.amount))}`}
                                            onClick={async () => {
                                                if (await confirmAction("Delete this payment? The invoice status will be worked out again.")) handleDeletePayment(p.id)
                                            }}
                                        >
                                            <Trash2 className="h-4 w-4 text-destructive" />
                                        </Button>
                                    </RequireRole>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {/* RECORD PAYMENT DIALOG */}
            <Dialog open={openPaymentModal} onOpenChange={setOpenPaymentModal}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Record payment</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleRecordPayment} className="space-y-4 py-4">
                        <div className="grid gap-2">
                            <Label htmlFor="amount">Amount *</Label>
                            <Input
                                id="amount"
                                type="number"
                                step="any"
                                max={balanceDue}
                                required
                                disabled={isPending}
                                value={paymentFormsState.amount}
                                onChange={(e) => setPaymentFormsState((s: CreatePaymentPayload) => ({ ...s, amount: Number(e.target.value) }))}
                            />
                            <p className="text-xs text-muted-foreground">Balance due: {formatCurrency(balanceDue, invoice.currency_code)}</p>
                        </div>
                        
                        <div className="grid gap-2">
                            <Label htmlFor="payment_date">Payment date *</Label>
                            <Input
                                id="payment_date"
                                type="date"
                                required
                                disabled={isPending}
                                value={paymentFormsState.payment_date}
                                onChange={(e) => setPaymentFormsState((s: CreatePaymentPayload) => ({ ...s, payment_date: e.target.value }))}
                            />
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="method">Payment method *</Label>
                            <Select 
                                value={paymentFormsState.payment_method} 
                                onValueChange={(v) => setPaymentFormsState((s: CreatePaymentPayload) => ({ ...s, payment_method: v as PaymentMethod }))}
                                disabled={isPending}
                            >
                                <SelectTrigger id="method">
                                    <SelectValue placeholder="Select method" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="BANK_TRANSFER">Bank transfer</SelectItem>
                                    <SelectItem value="CREDIT_CARD">Credit card</SelectItem>
                                    <SelectItem value="DEBIT_CARD">Debit card</SelectItem>
                                    <SelectItem value="UPI">UPI</SelectItem>
                                    <SelectItem value="CASH">Cash</SelectItem>
                                    <SelectItem value="CHEQUE">Cheque</SelectItem>
                                    <SelectItem value="OTHER">Other</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="reference">Reference / transaction ID</Label>
                            <Input
                                id="reference"
                                type="text"
                                disabled={isPending}
                                value={paymentFormsState.reference || ""}
                                onChange={(e) => setPaymentFormsState((s: CreatePaymentPayload) => ({ ...s, reference: e.target.value }))}
                                placeholder="Bank or payment reference"
                            />
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="notes">Notes</Label>
                            <Textarea
                                id="notes"
                                disabled={isPending}
                                value={paymentFormsState.notes || ""}
                                onChange={(e) => setPaymentFormsState((s: CreatePaymentPayload) => ({ ...s, notes: e.target.value }))}
                                placeholder="Additional details"
                                rows={2}
                            />
                        </div>

                        <DialogFooter className="pt-4">
                            <Button type="button" variant="outline" onClick={() => setOpenPaymentModal(false)} disabled={isPending}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={isPending}>
                                Save payment
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Invoice Template Studio Modal */}
            <InvoiceTemplateDialog
                open={openTemplateModal}
                onOpenChange={setOpenTemplateModal}
                invoice={{ ...invoice, template_id: currentTemplate }}
                onTemplateChanged={(newTpl) => setCurrentTemplate(newTpl)}
            />
        </div>
    )
}
