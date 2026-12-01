import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { zoneOf } from "@/lib/timezone"
import { isLocked, lockDateFrom, lockedMessage } from "@/lib/period-lock-rules"

export { isLocked, lockDateFrom, lockedMessage }

/**
 * Transaction locking (Phase 6 Step 1). A business locks its books up to a day (`settings.books.lockDate`,
 * YYYY-MM-DD): nothing dated on or before it can be created, edited, deleted or voided, and its journals are
 * never re-posted (not even by "Rebuild ledger"). An admin moves the date back with a reason (Finance → Lock period).
 * Typed document dates are calendar days at UTC midnight; timestamps ("now") count as the business's own day.
 * shortcut: actions check the lock before their transaction; a lock saved at that same moment is still caught where
 * the journal is written in the action's transaction (the ledger refuses, the action rolls back), but for documents
 * posted after their save (payments, bills, expenses) the document can save while its journal stays unchanged and the
 * failure goes to System Logs. Lock the tenant row inside each transaction if that ever matters.
 */

type Db = Prisma.TransactionClient | typeof prisma

export async function lockDateOf(db: Db, tenantId: string): Promise<string | null> {
    return (await lockOf(db, tenantId)).lock
}

/** The lock date and the business's time zone (to read timestamps as its own calendar day) */
export async function lockOf(db: Db, tenantId: string): Promise<{ lock: string | null; zone: string }> {
    // One read on the given client (safe inside a transaction)
    const t = await db.tenant.findUnique({ where: { id: tenantId }, select: { settings: true, countryCode: true } })
    return { lock: lockDateFrom(t?.settings), zone: zoneOf(t) }
}

/**
 * Throws (a message for the user) when any given date is on or before the lock date. Pass every date a change
 * touches: the new date and, for an edit or delete, the document's current date. Pass new Date() for "today".
 */
export async function assertOpenPeriod(tenantId: string, ...dates: (Date | string | null | undefined)[]): Promise<void> {
    return assertOpenPeriodIn(prisma, tenantId, ...dates)
}

/** Same, inside a transaction */
export async function assertOpenPeriodIn(tx: Db, tenantId: string, ...dates: (Date | string | null | undefined)[]): Promise<void> {
    const { lock, zone } = await lockOf(tx, tenantId)
    if (lock && dates.some((d) => isLocked(lock, d, zone))) throw new Error(lockedMessage(lock))
}

/** For actions that return { error }: the message, or null when every date is open */
export async function lockProblem(tenantId: string, ...dates: (Date | string | null | undefined)[]): Promise<string | null> {
    const { lock, zone } = await lockOf(prisma, tenantId)
    return lock && dates.some((d) => isLocked(lock, d, zone)) ? lockedMessage(lock) : null
}
