/**
 * Rental invoices (RENTAL_INVOICES_PLAN.md): the period billed and how a line's
 * description prints its units. Pure, shared by the server and the form.
 * Dates are calendar days ("YYYY-MM-DD"), worked out in UTC.
 */

export type RentalPeriodKind = "MONTH" | "WEEK" | "CUSTOM"

const DAY = 86_400_000
/** A real calendar day written YYYY-MM-DD */
export const isDay = (v: string) => {
    const d = new Date(`${v}T00:00:00Z`)
    // An impossible day (32 Dec) is an invalid Date, whose toISOString throws
    return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}
export const dayOf = (d: Date) => d.toISOString().slice(0, 10)
const at = (v: string) => new Date(`${v}T00:00:00Z`)
export const addDays = (v: string, n: number) => dayOf(new Date(at(v).getTime() + n * DAY))

/** Days in a period, both ends included (1 Dec–31 Dec = 31) */
export function periodDays(from: string, to: string): number {
    return Math.round((at(to).getTime() - at(from).getTime()) / DAY) + 1
}

/**
 * The last day of a period starting on `from`: a month runs to the day before the same date next
 * month (1 Dec → 31 Dec, 15 Dec → 14 Jan; 31 Jan → 28 Feb, the end of a shorter month), a week is 7 days; custom takes `to` as given.
 */
export function rentalPeriodEnd(kind: RentalPeriodKind, from: string, to?: string): string {
    if (!isDay(from)) throw new Error("Choose the rental start date")
    if (kind === "WEEK") return addDays(from, 6)
    if (kind === "MONTH") {
        const [y, m, d] = from.split("-").map(Number)
        // The day before the same date next month; when next month has no such date (31 Jan), its last day (28 Feb)
        const lastOfNext = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
        return d > lastOfNext ? dayOf(new Date(Date.UTC(y, m, lastOfNext))) : addDays(dayOf(new Date(Date.UTC(y, m, d))), -1)
    }
    if (!to || !isDay(to)) throw new Error("Choose the rental end date")
    if (to < from) throw new Error("The rental end date is before its start date")
    return to
}

/** The period after one that ran `from`–`to`: starts the next day, same kind (and the same number of days for custom) */
export function nextRentalPeriod(kind: RentalPeriodKind, from: string, to: string): { from: string; to: string } {
    const start = addDays(to, 1)
    return { from: start, to: kind === "CUSTOM" ? addDays(start, periodDays(from, to) - 1) : rentalPeriodEnd(kind, start) }
}

/**
 * Serials for print: a run of three or more with the same prefix and following numbers becomes a
 * range ("SN1000–SN1019"); the rest are listed as given. Sorted so runs are found whatever the order.
 */
export function compressSerials(serials: string[]): string {
    const parts = serials.map((s) => s.trim()).filter(Boolean)
    const parsed = parts.map((s) => {
        const m = /^(.*?)(\d+)$/.exec(s)
        return m ? { s, prefix: m[1], num: Number(m[2]), width: m[2].length } : { s, prefix: s, num: NaN, width: 0 }
    })
    parsed.sort((a, b) => (a.prefix === b.prefix && a.width === b.width && !Number.isNaN(a.num) ? a.num - b.num : a.s.localeCompare(b.s, "en", { numeric: true })))
    const out: string[] = []
    for (let i = 0; i < parsed.length; ) {
        let j = i
        while (
            j + 1 < parsed.length && !Number.isNaN(parsed[i].num) && parsed[j + 1].prefix === parsed[i].prefix &&
            parsed[j + 1].width === parsed[i].width && parsed[j + 1].num === parsed[j].num + 1
        ) j++
        if (j - i >= 2) out.push(`${parsed[i].s}–${parsed[j].s}`)
        else for (let k = i; k <= j; k++) out.push(parsed[k].s)
        i = j + 1
    }
    return out.join(", ")
}

const printDay = (v: string) => at(v).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })

/**
 * A rental line's description (owner decision: serial numbers in the item description):
 *   Laptop i5 16 GB
 *   Rental 1 Dec 2026 – 31 Dec 2026 (10 days at 150.00 a day)   ← the bracket only for custom periods
 *   S/N: SN1000–SN1019 (20)
 *   Unit codes: AST-004, AST-005                                 ← units with no serial number
 */
export function rentalLineDescription(input: {
    name: string
    /** The line's own description or specification, printed under the name */
    details?: string | null
    from: string
    to: string
    units: { serialNumber: string | null; assetCode: string }[]
    perDay?: { rate: string } | null
}): string {
    const days = periodDays(input.from, input.to)
    const details = (input.details ?? "").replace(/\r/g, "").trim()
    const lines = [input.name.trim(), ...(details ? [details] : []), `Rental ${printDay(input.from)} – ${printDay(input.to)}${input.perDay ? ` (${days} day${days === 1 ? "" : "s"} at ${input.perDay.rate} a day)` : ""}`]
    const serials = input.units.flatMap((u) => (u.serialNumber ? [u.serialNumber] : []))
    const codes = input.units.flatMap((u) => (u.serialNumber ? [] : [u.assetCode]))
    if (serials.length) lines.push(`S/N: ${compressSerials(serials)}${serials.length > 1 ? ` (${serials.length})` : ""}`)
    if (codes.length) lines.push(`Unit codes: ${compressSerials(codes)}`)
    return lines.join("\n")
}

/** Name and description back from a rental line's text (the period line marks where the description ends) */
export function rentalLineParts(text: string): { name: string; details: string } {
    const lines = text.split("\n")
    let period = -1
    for (let i = lines.length - 1; i > 0; i--) {
        if (/^Rental \d{1,2} \S+ \d{4} – /.test(lines[i])) {
            period = i
            break
        }
    }
    return { name: lines[0], details: period > 1 ? lines.slice(1, period).join("\n") : "" }
}

/** The daily job makes the next period's draft when the current period has this many days or fewer left */
export const NEXT_PERIOD_LEAD_DAYS = 3
