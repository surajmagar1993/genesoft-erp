import { prisma } from "@/lib/prisma"
import { addDays, dayOf } from "@/lib/rental-period"

/**
 * Units out on rent right now (open hires), each with the rental invoice that covers its current
 * period: the issued rental invoice of the same customer whose period ends on the hire's paid-until
 * day. Server-only; callers check the user, module and plan.
 */
export interface UnitOnHire {
    hireId: string
    assetId: string
    assetCode: string
    serialNumber: string | null
    name: string
    contactId: string
    customer: string
    /** Calendar days, YYYY-MM-DD */
    outDate: string
    paidUntil: string
    invoiceId: string | null
    invoiceNumber: string | null
    /** The item to sell this unit as, when it is a serial of an item with serial numbers (Step 5) */
    sellProductId: string | null
}

export async function unitsOnHire(tenantId: string): Promise<UnitOnHire[]> {
    const hires = await prisma.rentalHire.findMany({
        where: { tenantId, returnedAt: null },
        select: {
            id: true, assetId: true, contactId: true, outDate: true, paidUntil: true,
            asset: { select: { assetCode: true, serialNumber: true, name: true, product: { select: { id: true, tracksSerials: true } } } },
            contact: { select: { displayName: true } },
        },
    })
    if (!hires.length) return []
    const lines = await prisma.invoiceLineUnit.findMany({
        where: { tenantId, assetId: { in: hires.map((h) => h.assetId) }, invoiceItem: { invoice: { tenantId, kind: "RENTAL", status: { notIn: ["DRAFT", "CANCELLED"] } } } },
        select: { assetId: true, invoiceItem: { select: { invoice: { select: { id: true, invoiceNumber: true, contactId: true, rentalTo: true } } } } },
    })
    const covering = new Map<string, { id: string; invoiceNumber: string }>()
    for (const l of lines) {
        const inv = l.invoiceItem.invoice
        if (inv.rentalTo) covering.set(`${l.assetId}|${inv.contactId}|${dayOf(inv.rentalTo)}`, { id: inv.id, invoiceNumber: inv.invoiceNumber })
    }
    return hires
        .map((h) => {
            const paidUntil = dayOf(h.paidUntil)
            const inv = covering.get(`${h.assetId}|${h.contactId}|${paidUntil}`)
            return {
                hireId: h.id, assetId: h.assetId, assetCode: h.asset.assetCode, serialNumber: h.asset.serialNumber, name: h.asset.name,
                contactId: h.contactId, customer: h.contact.displayName, outDate: dayOf(h.outDate), paidUntil,
                invoiceId: inv?.id ?? null, invoiceNumber: inv?.invoiceNumber ?? null,
                sellProductId: h.asset.product?.tracksSerials && h.asset.serialNumber ? h.asset.product.id : null,
            }
        })
        .sort((a, b) => a.customer.localeCompare(b.customer) || a.paidUntil.localeCompare(b.paidUntil) || (a.serialNumber ?? a.assetCode).localeCompare(b.serialNumber ?? b.assetCode, "en", { numeric: true }))
}

/** How a unit stands against today: its paid period ended (overdue return), ends within 7 days (due back), or runs on */
export function hireState(paidUntil: string, today: string): "overdue" | "due" | "out" {
    if (paidUntil < today) return "overdue"
    return paidUntil <= addDays(today, 7) ? "due" : "out"
}

/** The rental invoices covering units out now, split by how their units stand (for the list's views) */
export function invoicesByHireState(units: UnitOnHire[], today: string): { onRent: string[]; dueBack: string[]; overdue: string[] } {
    const on = new Set<string>(), due = new Set<string>(), late = new Set<string>()
    for (const u of units) {
        if (!u.invoiceId) continue
        on.add(u.invoiceId)
        const s = hireState(u.paidUntil, today)
        if (s === "overdue") late.add(u.invoiceId)
        else if (s === "due") due.add(u.invoiceId)
    }
    return { onRent: [...on], dueBack: [...due], overdue: [...late] }
}
