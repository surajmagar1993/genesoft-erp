import type { StatusTone } from "@/components/documents/document-list-pane"

export const VENDOR_CREDIT_STATUS: Record<string, { label: string; tone: StatusTone }> = {
    OPEN: { label: "Open", tone: "info" },
    CLOSED: { label: "Used", tone: "success" },
    VOID: { label: "Void", tone: "muted" },
}
