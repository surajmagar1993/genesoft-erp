import { CheckCircle2, Clock, Send, XCircle } from "lucide-react"
import type { InvoiceStatus } from "@/app/actions/sales/invoices"
import { localeForCurrency } from "@/lib/utils"

/** How each invoice status is labelled in the list and on the invoice */
export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; variant: "default" | "secondary" | "outline" | "destructive"; icon: React.ComponentType<{ className?: string }> }> = {
    DRAFT: { label: "Draft", variant: "secondary", icon: Clock },
    SENT: { label: "Sent", variant: "outline", icon: Send },
    ACCEPTED: { label: "Accepted", variant: "default", icon: CheckCircle2 },
    REJECTED: { label: "Rejected", variant: "destructive", icon: XCircle },
    EXPIRED: { label: "Expired", variant: "outline", icon: XCircle },
    PAID: { label: "Paid", variant: "default", icon: CheckCircle2 },
    PARTIALLY_PAID: { label: "Partially Paid", variant: "outline", icon: Clock },
    OVERDUE: { label: "Overdue", variant: "destructive", icon: Clock },
    CANCELLED: { label: "Cancelled", variant: "destructive", icon: XCircle },
}

export const formatMoney = (amount: number, currency = "INR") =>
    new Intl.NumberFormat(localeForCurrency(currency), { style: "currency", currency }).format(amount)

// Document dates are stored at midnight UTC: show that date for every viewer (no day shift, same on server and browser)
export const formatDocDate = (dateStr: string | null | undefined) =>
    dateStr ? new Date(dateStr).toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" }) : "—"
