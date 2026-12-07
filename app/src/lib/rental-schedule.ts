import { prisma } from "@/lib/prisma"
import { businessToday } from "@/lib/attendance"
import { billNextPeriod } from "@/lib/rental-invoices"
import { addDays, dayOf, NEXT_PERIOD_LEAD_DAYS } from "@/lib/rental-period"
import { getPlanConfig } from "@/lib/plan-config"
import { getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { reportCaught } from "@/lib/error-reporting"

/**
 * Daily job (RENTAL_INVOICES_PLAN.md Step 7): for every issued rental invoice whose period ends within
 * NEXT_PERIOD_LEAD_DAYS of its business's today, still has units out paid up to its end and has no next
 * period yet, makes the next period's invoice as a draft to check (never issued or sent here). One period
 * per rental per day: the draft must be issued before the one after it can be made.
 */
export async function runDueRentalPeriods(deadline = Infinity): Promise<{ drafts: number; failed: number }> {
    // Starts from the hires still open (few), not every rental invoice ever issued
    const hires = await prisma.rentalHire.groupBy({
        by: ["tenantId", "contactId", "paidUntil"],
        where: { returnedAt: null, paidUntil: { lte: new Date(`${addDays(dayOf(new Date()), NEXT_PERIOD_LEAD_DAYS + 1)}T00:00:00Z`) } }, // widened by a day: each business's own today is checked below
    })
    if (!hires.length) return { drafts: 0, failed: 0 }
    // The issued rental invoice covering each group: the customer's one whose period ends on the paid-until day
    const covering = await prisma.invoice.findMany({
        where: { kind: "RENTAL", status: { notIn: ["DRAFT", "CANCELLED"] }, OR: hires.map((h) => ({ tenantId: h.tenantId, contactId: h.contactId, rentalTo: h.paidUntil })) },
        select: { id: true, tenantId: true, rentalTo: true },
        orderBy: { rentalTo: "asc" },
    })
    const billed = new Set((await prisma.invoice.findMany({
        where: { rentalPrevInvoiceId: { in: covering.map((c) => c.id) }, status: { not: "CANCELLED" } },
        select: { rentalPrevInvoiceId: true },
    })).map((n) => n.rentalPrevInvoiceId))
    const candidates = covering.filter((c) => !billed.has(c.id))

    const config = await getPlanConfig()
    const tenants = new Map<string, { today: string; allowed: boolean }>()
    const madeFor = new Map<string, number>()
    let drafts = 0
    let failed = 0
    for (const c of candidates) {
        if (Date.now() >= deadline) break // the rest wait for tomorrow's run
        try {
            if (!tenants.has(c.tenantId)) {
                const [{ today }, plan] = await Promise.all([businessToday(c.tenantId), getEffectivePlan(c.tenantId)])
                tenants.set(c.tenantId, { today, allowed: planAllows(config, plan.tier, "rentals") })
            }
            const t = tenants.get(c.tenantId)!
            if (!t.allowed || dayOf(c.rentalTo!) > addDays(t.today, NEXT_PERIOD_LEAD_DAYS)) continue
            // Another rental of the same customer may end the same day with all its own units back: nothing to bill
            const stillOut = await prisma.rentalHire.count({ where: { tenantId: c.tenantId, returnedAt: null, paidUntil: c.rentalTo!, asset: { lineUnits: { some: { invoiceItem: { invoiceId: c.id } } } } } })
            if (!stillOut) continue
            await billNextPeriod(c.tenantId, c.id, t.today)
            drafts++
            madeFor.set(c.tenantId, (madeFor.get(c.tenantId) ?? 0) + 1)
        } catch (err) {
            failed++
            await reportCaught(err, "rental next period", { tenantId: c.tenantId, invoiceId: c.id })
        }
    }

    // Admins and managers are told there are drafts to check
    for (const [tenantId, n] of madeFor) {
        const users = await prisma.user.findMany({ where: { tenantId, isActive: true, role: { in: ["ADMIN", "MANAGER"] } }, select: { id: true } })
        if (!users.length) continue
        await prisma.notification.createMany({
            data: users.map((u) => ({
                type: "invoice", tenantId, userId: u.id, isRead: false,
                title: `${n} rental invoice${n === 1 ? "" : "s"} for the next period to check`,
                description: "Drafts for the units still out on rent. Check them, then issue or send them.",
                link: "/sales/rental/invoices?view=draft",
            })),
        })
    }
    return { drafts, failed }
}
