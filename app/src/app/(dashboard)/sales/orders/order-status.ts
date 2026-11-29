import type { StatusTone } from "@/components/documents/document-list-pane"
import { parseDocDate } from "../invoices/invoice-status"

/** How each sales order status reads in the list and on the order */
export const ORDER_STATUS: Record<string, { label: string; tone: StatusTone }> = {
    DRAFT: { label: "Draft", tone: "muted" },
    CONFIRMED: { label: "Confirmed", tone: "info" },
    PROCESSING: { label: "Processing", tone: "warning" },
    SHIPPED: { label: "Shipped", tone: "info" },
    DELIVERED: { label: "Delivered", tone: "success" },
    CANCELLED: { label: "Cancelled", tone: "muted" },
}

/** Whole days an open order is past its expected date (0 when on time, delivered or cancelled) */
export function daysLate(expected: string | null | undefined, status: string, now = new Date()): number {
    if (!expected || ["DELIVERED", "CANCELLED"].includes(status)) return 0
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    return Math.max(0, Math.round((today - parseDocDate(expected).getTime()) / 86_400_000))
}
