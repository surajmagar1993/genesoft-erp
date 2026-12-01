/** Ageing for receivables and payables: days past the due date, grouped in 15- or 30-day steps (owner decision, Phase 4). */

export type AgeingStep = 15 | 30

export function parseAgeingStep(raw: unknown): AgeingStep {
    return String(raw) === "30" ? 30 : 15
}

/** Five columns: Current (not yet due), three steps, then everything later */
export function ageingBuckets(step: AgeingStep): string[] {
    return ["Current", `1–${step}`, `${step + 1}–${2 * step}`, `${2 * step + 1}–${3 * step}`, `Over ${3 * step}`]
}

/** Column index (0–4) for a number of days past due; not due yet (≤ 0) is Current */
export function bucketIndex(daysPastDue: number, step: AgeingStep): number {
    if (daysPastDue <= 0) return 0
    return Math.min(4, Math.ceil(daysPastDue / step))
}

/** Whole calendar days from one YYYY-MM-DD to another (negative when `to` is earlier) */
export function daysBetween(from: string, to: string): number {
    const d = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
    return Math.round((d(to) - d(from)) / 86_400_000)
}

/** A calendar day (YYYY-MM-DD) from a stored date (saved at UTC midnight) */
export const ymdOf = (d: Date) => d.toISOString().slice(0, 10)

export function isYmd(v: unknown): v is string {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
    const d = new Date(v + "T00:00:00Z")
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v // 2026-02-30 doesn't round-trip
}

/**
 * The business's calendar day for a stored document date. Most dates are saved as the day at UTC midnight;
 * some paths (order → invoice, recurring and project invoices, credit-note applications) save the moment,
 * which belongs to the business's own day in its time zone.
 */
export function docDay(d: Date, timeZone: string): string {
    if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0) return ymdOf(d)
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
}

/** Query bounds wide enough for any time zone (± 14 h) around [from, to]; filter with docDay afterwards */
export function widenedRange(from: string | null, to: string): { gte?: Date; lte: Date } {
    const lte = new Date(Date.parse(`${to}T23:59:59.999Z`) + 14 * 3_600_000)
    return from ? { gte: new Date(Date.parse(`${from}T00:00:00.000Z`) - 14 * 3_600_000), lte } : { lte }
}
