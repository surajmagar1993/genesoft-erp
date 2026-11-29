import type { StatusTone } from "@/components/documents/document-list-pane"

/** How each credit note status reads in the list and on the note */
export const CREDIT_NOTE_STATUS: Record<string, { label: string; tone: StatusTone }> = {
    DRAFT: { label: "Draft", tone: "muted" },
    ISSUED: { label: "Open", tone: "info" },
    APPLIED: { label: "Used", tone: "success" },
    REFUNDED: { label: "Refunded", tone: "success" },
    VOID: { label: "Void", tone: "muted" },
}

/** Why the customer is credited (CreditNoteReason) */
export const CREDIT_NOTE_REASON: Record<string, string> = {
    GOODS_RETURN: "Goods returned",
    OVERBILLING: "Overbilled",
    ORDER_CANCELLATION: "Order cancelled",
    DEFECTIVE_PRODUCT: "Defective product",
    GOODWILL_DISCOUNT: "Goodwill discount",
    OTHER: "Other",
}
