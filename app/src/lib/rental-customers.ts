import { prisma } from "@/lib/prisma"
import { roundMoney } from "@/lib/gst-engine"
import { dayOf } from "@/lib/rental-period"
import { unitsOnHire, type UnitOnHire } from "@/lib/rental-on-hire"

/**
 * Customers who rent from the business (Rentals → Rental customers): who has units out now, their
 * rental invoices and what they owe on them. Server-only; callers check the user, module and plan.
 */

const RENTAL_KINDS = ["RENTAL", "RENTAL_CHARGES"] as const
/** Issued and not fully paid (as the invoice list's Unpaid view) */
const UNPAID = ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"]

export interface RentalCustomerRow {
    contactId: string
    name: string
    unitsOnRent: number
    /** Issued rental invoices not paid in full */
    openInvoices: number
    /** What's left to pay on them, per currency */
    due: { currency: string; amount: number }[]
    lastInvoiceDate: string
}

export interface RentalCustomerInvoice {
    id: string
    number: string
    kind: "RENTAL" | "RENTAL_CHARGES"
    date: string
    from: string | null
    to: string | null
    status: string
    currency: string
    total: number
    balance: number
}

export interface RentalCustomerDetail {
    contactId: string
    name: string
    onRent: UnitOnHire[]
    invoices: RentalCustomerInvoice[]
    returned: { hireId: string; label: string; name: string; outDate: string; returnedAt: string; note: string | null }[]
}

async function rentalInvoices(tenantId: string, contactId?: string) {
    const invoices = await prisma.invoice.findMany({
        where: { tenantId, kind: { in: [...RENTAL_KINDS] }, ...(contactId ? { contactId } : {}) },
        select: { id: true, invoiceNumber: true, kind: true, status: true, invoiceDate: true, rentalFrom: true, rentalTo: true, total: true, currencyCode: true, contactId: true, contact: { select: { displayName: true } } },
        orderBy: [{ invoiceDate: "desc" }, { invoiceNumber: "desc" }],
    })
    const paid = invoices.length
        ? await prisma.payment.groupBy({ by: ["invoiceId"], where: { tenantId, invoiceId: { in: invoices.map((i) => i.id) } }, _sum: { amount: true } })
        : []
    const paidOf = new Map(paid.map((p) => [p.invoiceId, Number(p._sum.amount ?? 0)]))
    return invoices.map((i) => ({
        ...i,
        balance: UNPAID.includes(i.status) ? Math.max(0, roundMoney(Number(i.total) - (paidOf.get(i.id) ?? 0))) : 0,
    }))
}

/** Every customer with a rental invoice (drafts included), most recent first */
export async function rentalCustomers(tenantId: string): Promise<RentalCustomerRow[]> {
    const [invoices, units] = await Promise.all([rentalInvoices(tenantId), unitsOnHire(tenantId)])
    const rows = new Map<string, RentalCustomerRow>()
    for (const inv of invoices) {
        const row = rows.get(inv.contactId) ?? { contactId: inv.contactId, name: inv.contact.displayName, unitsOnRent: 0, openInvoices: 0, due: [], lastInvoiceDate: dayOf(inv.invoiceDate) }
        if (inv.balance > 0) {
            row.openInvoices++
            const cur = row.due.find((d) => d.currency === inv.currencyCode)
            if (cur) cur.amount = roundMoney(cur.amount + inv.balance)
            else row.due.push({ currency: inv.currencyCode, amount: inv.balance })
        }
        rows.set(inv.contactId, row)
    }
    for (const u of units) {
        const row = rows.get(u.contactId)
        if (row) row.unitsOnRent++
    }
    return [...rows.values()]
}

/** One rental customer: units out now, their rental invoices and units they returned; null if not a rental customer */
export async function rentalCustomer(tenantId: string, contactId: string): Promise<RentalCustomerDetail | null> {
    const [contact, invoices, units, returned] = await Promise.all([
        prisma.contact.findFirst({ where: { id: contactId, tenantId }, select: { displayName: true } }),
        rentalInvoices(tenantId, contactId),
        unitsOnHire(tenantId),
        prisma.rentalHire.findMany({
            where: { tenantId, contactId, returnedAt: { not: null } },
            select: { id: true, outDate: true, returnedAt: true, returnNotes: true, asset: { select: { assetCode: true, serialNumber: true, name: true } } },
            orderBy: { returnedAt: "desc" },
            take: 100,
        }),
    ])
    if (!contact || (!invoices.length && !returned.length)) return null
    return {
        contactId,
        name: contact.displayName,
        onRent: units.filter((u) => u.contactId === contactId),
        invoices: invoices.map((i) => ({
            id: i.id, number: i.invoiceNumber, kind: i.kind as RentalCustomerInvoice["kind"], date: dayOf(i.invoiceDate),
            from: i.rentalFrom ? dayOf(i.rentalFrom) : null, to: i.rentalTo ? dayOf(i.rentalTo) : null,
            status: i.status, currency: i.currencyCode, total: Number(i.total), balance: i.balance,
        })),
        returned: returned.map((h) => ({
            hireId: h.id, label: h.asset.serialNumber ? `S/N ${h.asset.serialNumber}` : h.asset.assetCode, name: h.asset.name,
            outDate: dayOf(h.outDate), returnedAt: dayOf(h.returnedAt!), note: h.returnNotes,
        })),
    }
}
