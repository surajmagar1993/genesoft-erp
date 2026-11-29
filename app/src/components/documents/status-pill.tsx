import { cn } from "@/lib/utils"
import type { StatusTone } from "./document-list-pane"

const TONE_PILL: Record<StatusTone, string> = {
    muted: "border-border text-muted-foreground",
    info: "border-sky-600/40 text-sky-700 dark:text-sky-400",
    success: "border-emerald-600/40 text-emerald-700 dark:text-emerald-400",
    warning: "border-amber-600/40 text-amber-700 dark:text-amber-400",
    danger: "border-red-600/40 text-red-700 dark:text-red-400",
}

/** A document's status beside its number (readable in light and dark mode) */
export function StatusPill({ label, tone }: { label: string; tone: StatusTone }) {
    return <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide", TONE_PILL[tone])}>{label}</span>
}
