import type { StatusTone } from "@/components/documents/document-list-pane"
import { parseDocDate } from "../../sales/invoices/invoice-status"

/** How each bill status reads in the list and on the bill */
export const BILL_STATUS: Record<string, { label: string; tone: StatusTone }> = {
    DRAFT: { label: "Draft", tone: "muted" },
    OPEN: { label: "Open", tone: "info" },
    PARTIALLY_PAID: { label: "Partly paid", tone: "warning" },
    PAID: { label: "Paid", tone: "success" },
    VOID: { label: "Void", tone: "muted" },
}

/** Whole days an unpaid bill is past its due date (0 when not due yet, paid, draft or void) */
export function billDaysOverdue(due: string | null | undefined, status: string, now = new Date()): number {
    if (!due || !["OPEN", "PARTIALLY_PAID"].includes(status)) return 0
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    return Math.max(0, Math.round((today - parseDocDate(due).getTime()) / 86_400_000))
}
