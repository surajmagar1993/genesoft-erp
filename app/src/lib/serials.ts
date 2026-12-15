import type { SerialStatus } from "@prisma/client"

/**
 * Serial items (SERIAL_ITEMS_PLAN.md): an item with `tracksSerials` is one model, and each unit is a
 * `product_serials` row. These rules are pure so screens, actions and tests share them.
 *
 * Statuses: AVAILABLE in a warehouse, MAINTENANCE (still ours, being repaired), ALLOCATED (out on rent),
 * SOLD (on an issued invoice), DEFECTIVE (written off by a stock adjustment). RETURNED is an old value
 * from Batch & serial and is treated like AVAILABLE.
 */

/** Units we hold: the item's stock is the count of these, per warehouse and in all */
export const ON_HAND: readonly SerialStatus[] = ["AVAILABLE", "MAINTENANCE", "RETURNED"]

export const SERIAL_STATUS_LABEL: Record<SerialStatus, string> = {
    AVAILABLE: "In stock",
    MAINTENANCE: "In maintenance",
    ALLOCATED: "On rent",
    SOLD: "Sold",
    DEFECTIVE: "Written off",
    RETURNED: "In stock",
}

export const MAX_SERIAL_LENGTH = 100
/** At most this many serials in one stock adjustment or paste */
export const MAX_SERIALS_PER_CHANGE = 500

export function isOnHand(status: SerialStatus): boolean {
    return ON_HAND.includes(status)
}

/** Trimmed, inner runs of spaces made one; the stored form of a typed or scanned serial */
export function cleanSerial(s: string): string {
    return s.trim().replace(/\s+/g, " ")
}

/** Case doesn't make two serials different (a scanner and a person typing must match) */
export const serialKey = (s: string) => cleanSerial(s).toLowerCase()

/**
 * Stock worked out from the serials: units on hand in all and per warehouse (an on-hand serial
 * without a warehouse counts in the total only).
 */
export function stockFromSerials(serials: { status: SerialStatus; warehouseId: string | null }[]): { total: number; byWarehouse: Map<string, number> } {
    const byWarehouse = new Map<string, number>()
    let total = 0
    for (const s of serials) {
        if (!isOnHand(s.status)) continue
        total++
        if (s.warehouseId) byWarehouse.set(s.warehouseId, (byWarehouse.get(s.warehouseId) ?? 0) + 1)
    }
    return { total, byWarehouse }
}

/** What moves a serial from one status to another; every change in the app names one of these */
export type SerialEvent =
    | "STOCK_IN"      // new unit received or found (no row yet)
    | "WRITE_OFF"     // stock adjustment out: damaged, lost, used
    | "RESTORE"       // a written-off unit is back in stock (repaired, found)
    | "MAINTENANCE"   // sent for repair, still ours
    | "BACK_FROM_MAINTENANCE"
    | "SELL"          // on an issued sales invoice
    | "UNSELL"        // that invoice cancelled or deleted, or a credit note restocks it
    | "RENT_OUT"      // on an issued rental invoice
    | "RENT_BACK"     // received back from the customer
    | "SELL_RENTED"   // a rented unit bought by the renting customer

const MOVES: Record<SerialEvent, { from: readonly SerialStatus[] | null; to: SerialStatus }> = {
    STOCK_IN: { from: null, to: "AVAILABLE" },
    WRITE_OFF: { from: ["AVAILABLE", "MAINTENANCE", "RETURNED"], to: "DEFECTIVE" },
    RESTORE: { from: ["DEFECTIVE"], to: "AVAILABLE" },
    MAINTENANCE: { from: ["AVAILABLE", "RETURNED"], to: "MAINTENANCE" },
    BACK_FROM_MAINTENANCE: { from: ["MAINTENANCE"], to: "AVAILABLE" },
    SELL: { from: ["AVAILABLE", "RETURNED"], to: "SOLD" },
    UNSELL: { from: ["SOLD"], to: "AVAILABLE" },
    RENT_OUT: { from: ["AVAILABLE", "RETURNED"], to: "ALLOCATED" },
    RENT_BACK: { from: ["ALLOCATED"], to: "AVAILABLE" },
    SELL_RENTED: { from: ["ALLOCATED"], to: "SOLD" },
}

/**
 * The status after `event`, or a message saying why the serial can't take it. `current` is null for a
 * serial that isn't recorded yet (only STOCK_IN creates one).
 */
export function serialMove(serial: string, current: SerialStatus | null, event: SerialEvent): { to: SerialStatus } | { problem: string } {
    const move = MOVES[event]
    if (move.from === null) {
        return current === null ? { to: move.to } : { problem: `Serial ${serial} is already recorded` }
    }
    if (current === null) return { problem: `Serial ${serial} isn't recorded for this item` }
    if (!move.from.includes(current)) return { problem: `Serial ${serial} is ${SERIAL_STATUS_LABEL[current].toLowerCase()}` }
    return { to: move.to }
}

/**
 * Problems with a list of new serials before they are recorded: blank or too long entries, the same
 * serial twice (any case), too many at once, and serials already in use in the business (`taken`, keys
 * from `serialKey`, from this item, other items or rental units). Empty when the list can be saved.
 */
export function newSerialProblems(serials: string[], taken: ReadonlySet<string>): string[] {
    const problems: string[] = []
    if (serials.length === 0) problems.push("Enter at least one serial number")
    if (serials.length > MAX_SERIALS_PER_CHANGE) problems.push(`At most ${MAX_SERIALS_PER_CHANGE} serial numbers at a time`)
    const seen = new Set<string>()
    for (const raw of serials) {
        const s = cleanSerial(raw)
        if (!s) { problems.push("A serial number is blank"); continue }
        if (s.length > MAX_SERIAL_LENGTH) { problems.push(`Serial ${s.slice(0, 20)}… is longer than ${MAX_SERIAL_LENGTH} characters`); continue }
        const k = serialKey(s)
        if (seen.has(k)) problems.push(`Serial ${s} is entered twice`)
        else if (taken.has(k)) problems.push(`Serial ${s} is already in use`)
        seen.add(k)
    }
    return problems
}
