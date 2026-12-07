import type { Prisma } from "@prisma/client"
import { CREDIT_APPLICATION_PREFIX, DEPOSIT_APPLICATION_PREFIX, DEPOSIT_REFUND_PREFIX, VENDOR_CREDIT_APPLICATION_PREFIX } from "@/lib/ledger"

/**
 * When a credit's use on an invoice or bill goes away (that payment deleted, or its invoice/bill deleted), the credit
 * gets the amount back: a vendor credit's used amount goes down (open again), a customer credit note's remaining
 * credit goes up (issued again), a rental deposit holds the amount kept or refunded again. Inside the caller's transaction, before or after the payments are deleted.
 */
export async function releaseCreditUses(tx: Prisma.TransactionClient, tenantId: string, payments: { reference: string | null; amount: unknown; contactId: string | null }[]): Promise<void> {
    for (const p of payments) {
        const amount = Number(p.amount)
        if (!p.reference || !(amount > 0)) continue
        if (p.reference.startsWith(VENDOR_CREDIT_APPLICATION_PREFIX)) {
            const creditNumber = p.reference.slice(VENDOR_CREDIT_APPLICATION_PREFIX.length)
            const vc = await tx.vendorCredit.findFirst({ where: { tenantId, creditNumber, ...(p.contactId ? { contactId: p.contactId } : {}) }, select: { id: true, status: true } })
            if (!vc) continue
            await tx.$queryRaw`SELECT id FROM vendor_credits WHERE id = ${vc.id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
            await tx.vendorCredit.updateMany({ where: { id: vc.id, tenantId }, data: { usedAmount: { decrement: amount }, ...(vc.status === "VOID" ? {} : { status: "OPEN" }) } })
        } else if (p.reference.startsWith(DEPOSIT_APPLICATION_PREFIX) || p.reference.startsWith(DEPOSIT_REFUND_PREFIX)) {
            const kept = p.reference.startsWith(DEPOSIT_APPLICATION_PREFIX)
            const id = p.reference.slice((kept ? DEPOSIT_APPLICATION_PREFIX : DEPOSIT_REFUND_PREFIX).length)
            const rows: { id: string }[] = await tx.$queryRaw`SELECT id FROM rental_deposits WHERE id::text = ${id} AND tenant_id = ${tenantId}::uuid FOR UPDATE`
            if (!rows.length) continue
            await tx.rentalDeposit.updateMany({ where: { id: rows[0].id, tenantId }, data: { ...(kept ? { kept: { decrement: amount } } : { refunded: { decrement: amount } }), status: "HELD", settledOn: null } })
        } else if (p.reference.startsWith(CREDIT_APPLICATION_PREFIX)) {
            const creditNoteNumber = p.reference.slice(CREDIT_APPLICATION_PREFIX.length)
            const cn = await tx.creditNote.findFirst({ where: { tenantId, creditNoteNumber, ...(p.contactId ? { contactId: p.contactId } : {}) }, select: { id: true, status: true } })
            if (!cn) continue
            await tx.$queryRaw`SELECT id FROM credit_notes WHERE id = ${cn.id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
            await tx.creditNote.updateMany({ where: { id: cn.id, tenantId }, data: { allocatedAmount: { decrement: amount }, remainingBalance: { increment: amount }, ...(cn.status === "VOID" ? {} : { status: "ISSUED" }) } })
        }
    }
}
