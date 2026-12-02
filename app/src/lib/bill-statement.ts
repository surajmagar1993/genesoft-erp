import { prisma } from "@/lib/prisma"
import { recordContactTransaction } from "@/lib/contact-ledger"
import { reportCaught } from "@/lib/error-reporting"

/**
 * A bill on its supplier's statement (Phase 6 Step 4): an open bill has one entry (we owe them, negative); a draft
 * has none. Used where a bill opens or goes back to draft outside createBill/updateBill (approval, purchase order).
 * Never throws: a failure goes to System Logs.
 */
export async function putBillOnStatement(tenantId: string, billId: string): Promise<void> {
    try {
        const b = await prisma.bill.findFirst({ where: { id: billId, tenantId }, select: { contactId: true, total: true, currencyCode: true, billNumber: true, billDate: true, status: true } })
        if (!b?.contactId || b.status === "DRAFT" || b.status === "VOID") return
        if (await prisma.ledgerEntry.count({ where: { tenantId, referenceId: billId } })) return
        await recordContactTransaction(tenantId, { contactId: b.contactId, type: "INVOICE", amount: -Math.abs(Number(b.total)), currencyCode: b.currencyCode, referenceId: billId, description: `Bill ${b.billNumber}`, date: b.billDate })
    } catch (err) {
        await reportCaught(err, "bill opened: supplier statement entry", { tenantId, billId })
    }
}

/** Takes a bill off its supplier's statement (back to draft): its entry goes and the balance is restored */
export async function takeBillOffStatement(tenantId: string, billId: string): Promise<void> {
    try {
        const entry = await prisma.ledgerEntry.findFirst({ where: { tenantId, referenceId: billId } })
        if (!entry) return
        await prisma.$transaction(async (tx) => {
            await tx.contact.updateMany({ where: { id: entry.contactId, tenantId }, data: { balance: { decrement: entry.amount } } })
            await tx.ledgerEntry.deleteMany({ where: { id: entry.id, tenantId } })
        })
    } catch (err) {
        await reportCaught(err, "bill back to draft: supplier statement entry", { tenantId, billId })
    }
}
