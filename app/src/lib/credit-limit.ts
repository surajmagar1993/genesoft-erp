import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"

/**
 * Customer credit limit: an issued invoice may not take the customer's
 * outstanding balance above their limit (no limit = no check). Drafts and
 * proformas aren't checked. `increase` is what this save adds to the balance.
 */
export async function assertCreditLimit(tenantId: string, contactId: string | null | undefined, increase: number, db: Prisma.TransactionClient | typeof prisma = prisma) {
    if (!contactId || !(increase > 0)) return
    const c = await db.contact.findFirst({ where: { id: contactId, tenantId }, select: { creditLimit: true, balance: true, displayName: true, currencyCode: true } })
    const limit = Number(c?.creditLimit || 0)
    if (!c || !(limit > 0)) return
    const after = Number(c.balance || 0) + increase
    if (after > limit + 0.005) {
        throw new Error(`This would take ${c.displayName}'s balance to ${after.toFixed(2)}, over their credit limit of ${limit.toFixed(2)}. Record a payment or raise the limit first.`)
    }
}
