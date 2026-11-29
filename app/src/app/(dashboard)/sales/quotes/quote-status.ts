import type { StatusTone } from "@/components/documents/document-list-pane"
import { parseDocDate } from "../invoices/invoice-status"

/** How each quote status reads in the list and on the quote */
export const QUOTE_STATUS: Record<string, { label: string; tone: StatusTone }> = {
    DRAFT: { label: "Draft", tone: "muted" },
    SENT: { label: "Sent", tone: "info" },
    ACCEPTED: { label: "Accepted", tone: "success" },
    REJECTED: { label: "Declined", tone: "danger" },
    EXPIRED: { label: "Expired", tone: "warning" },
}

/** Whole days a draft or sent quote is past its "valid until" date (0 when still valid) */
export function daysPastValidity(validUntil: string | null | undefined, status: string, now = new Date()): number {
    if (!validUntil || !["DRAFT", "SENT"].includes(status)) return 0
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    return Math.max(0, Math.round((today - parseDocDate(validUntil).getTime()) / 86_400_000))
}
