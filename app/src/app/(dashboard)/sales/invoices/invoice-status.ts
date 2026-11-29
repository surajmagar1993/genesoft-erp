import { CheckCircle2, Clock, Send, XCircle } from "lucide-react"
import type { InvoiceStatus } from "@/app/actions/sales/invoices"
import { localeForCurrency } from "@/lib/utils"
import type { StatusTone } from "@/components/documents/document-list-pane"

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

/** Status colour in lists (coloured text, as Zoho Books) */
export const INVOICE_TONE: Record<string, StatusTone> = {
    DRAFT: "muted", SENT: "info", VIEWED: "info", ACCEPTED: "success", REJECTED: "danger", EXPIRED: "muted",
    PAID: "success", PARTIALLY_PAID: "warning", OVERDUE: "danger", CANCELLED: "muted",
}

/**
 * A stored document date as a Date. Rows from toRow() carry no zone ("2026-11-29T00:00:00"), which a
 * browser would read as local time (the 28th in UTC for India): they are UTC like every document date.
 */
export function parseDocDate(value: string): Date {
    return new Date(/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value) ? `${value}Z` : value)
}

/** Whole days an unpaid invoice is past its due date (0 when not due yet); dates are stored at midnight UTC */
export function daysOverdue(dueDate: string | null | undefined, status: string, now = new Date()): number {
    if (!dueDate || !["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"].includes(status)) return 0
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    return Math.max(0, Math.round((today - parseDocDate(dueDate).getTime()) / 86_400_000))
}

export const formatMoney = (amount: number, currency = "INR") =>
    new Intl.NumberFormat(localeForCurrency(currency), { style: "currency", currency }).format(amount)

// Document dates are stored at midnight UTC: show that date for every viewer (no day shift, same on server and browser)
export const formatDocDate = (dateStr: string | null | undefined) =>
    dateStr ? parseDocDate(dateStr).toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" }) : "—"
