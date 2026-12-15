import { cn } from "@/lib/utils"
import type { StatusTone } from "./document-list-pane"

const TONE_PILL: Record<StatusTone, string> = {
    muted: "border-border text-muted-foreground",
    info: "border-info/40 text-info",
    success: "border-success/40 text-success",
    warning: "border-warning/40 text-warning",
    danger: "border-danger/40 text-danger",
}

/** A document's status beside its number (readable in light and dark mode) */
export function StatusPill({ label, tone }: { label: string; tone: StatusTone }) {
    return <span className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold ", TONE_PILL[tone])}>{label}</span>
}
