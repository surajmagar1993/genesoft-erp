/** Transaction locking, the pure rules (no database): see period-lock.ts */

export function lockDateFrom(settings: unknown): string | null {
    const v = ((settings ?? {}) as { books?: { lockDate?: unknown } }).books?.lockDate
    return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null
}

/**
 * A date's calendar day. Typed document dates are stored at UTC midnight, so they are their UTC day; a timestamp
 * with a time of day ("now", when no date was typed) is the business's own day where it is. Unreadable = null.
 */
function dayOf(d: Date | string | null | undefined, zone: string): string | null {
    if (d === null || d === undefined || d === "") return null
    if (typeof d === "string") {
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d
        d = new Date(d)
    }
    if (Number.isNaN(d.getTime())) return null
    const atMidnight = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0
    return atMidnight ? d.toISOString().slice(0, 10) : new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
}

/** On or before the lock date. A date that can't be read counts as locked (never let it slip through). */
export const isLocked = (lockDate: string | null, d: Date | string | null | undefined, zone = "UTC") => {
    if (!lockDate || d === null || d === undefined || d === "") return false
    const day = dayOf(d, zone)
    return !day || day <= lockDate
}

const long = (ymd: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`))

/** The message people see; also used by actions that return { error } instead of throwing */
export function lockedMessage(lockDate: string): string {
    return `The books are locked up to ${long(lockDate)}. Use a date after it, or ask an admin to unlock the period (Finance → Lock period).`
}

