/** Invoices list summary strip: what customers still owe, by when it falls due (Zoho Books style) */

export type DueBucket = "overdue" | "today" | "soon"

export interface InvoiceDueSummary {
    /** In the business's currency; null when a foreign invoice's rate isn't known */
    overdue: number | null
    dueToday: number | null
    dueSoon: number | null
    currency: string
}

/** Which bucket an unpaid invoice's due date falls in, against today's UTC date; null if later than 30 days or no due date */
export function dueBucket(dueDate: Date | null, today: Date): DueBucket | null {
    if (!dueDate) return null
    const day = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate())
    const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
    if (day < t) return "overdue"
    if (day === t) return "today"
    if (day <= t + 30 * 86_400_000) return "soon"
    return null
}
