import { afterEach, describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/prisma"
import { issueRentalInvoice, receiveRentalUnits, saveRentalInvoice } from "@/lib/rental-invoices"
import { runDueRentalPeriods } from "@/lib/rental-schedule"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const on = (day: string) => vi.setSystemTime(new Date(`${day}T06:00:00Z`))
const serials = (description: string) => description.split("\n").at(-1)

describe("rental next-period schedule (daily job)", () => {
    afterEach(() => { vi.useRealTimers() })

    it("a 3-month hire gets each next period as a draft with the same serials, only near the period's end, once, and none once the units are back", async () => {
        vi.useFakeTimers({ toFake: ["Date"] })
        on("2026-12-01")
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR", plan: "PRO" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const wh = await prisma.warehouse.create({ data: { tenantId: tenant.id, name: "Main", code: "MAIN", isDefault: true } })
        for (const sn of ["PJ100", "PJ101", "PJ102"]) {
            const p = await prisma.product.create({ data: { tenantId: tenant.id, name: "Projector", modelNo: "PJ-1", serialNo: sn, stockQty: 1 } })
            await prisma.warehouseStock.create({ data: { tenantId: tenant.id, warehouseId: wh.id, productId: p.id, quantity: 1 } })
        }
        const first = await saveRentalInvoice(tenant.id, {
            contactId: customer.id, invoiceDate: "2026-12-01", paymentTerms: "NET_15", period: { kind: "MONTH", from: "2026-12-01" },
            lines: [{ model: { modelNo: "PJ-1" }, quantity: 2, rate: 1500 }], issue: true,
        })
        // A second December rental to the same customer, its unit back early: never billed again, never an error
        const other = await saveRentalInvoice(tenant.id, {
            contactId: customer.id, invoiceDate: "2026-12-01", paymentTerms: "NET_15", period: { kind: "MONTH", from: "2026-12-01" },
            lines: [{ model: { modelNo: "PJ-1" }, quantity: 1, rate: 1500 }], issue: true,
        })
        const otherUnit = await prisma.invoiceLineUnit.findFirstOrThrow({ where: { invoiceItem: { invoiceId: other.id } } })
        await receiveRentalUnits(tenant.id, { returnDate: "2026-12-05", units: [{ assetId: otherUnit.assetId, condition: "GOOD" }] })
        const drafts = () => prisma.invoice.findMany({ where: { tenantId: tenant.id, kind: "RENTAL", status: "DRAFT" }, include: { items: true } })
        // The job runs over every business (other test files share the database): count this one's drafts
        const run = async () => { await runDueRentalPeriods(); return (await drafts()).length }

        // Too early: more than 3 days of the period left
        on("2026-12-27")
        expect(await run()).toBe(0)

        on("2026-12-29")
        expect(await run()).toBe(1)
        const [jan] = await drafts()
        expect(jan).toMatchObject({ rentalPrevInvoiceId: first.id })
        expect(jan.invoiceDate.toISOString().slice(0, 10)).toBe("2026-12-29")
        expect(jan.rentalFrom!.toISOString().slice(0, 10)).toBe("2027-01-01")
        expect(serials(jan.items[0].description)).toBe("S/N: PJ100, PJ101 (2)")
        // Run again the same day (or the next): nothing more, the draft waits to be checked
        expect(await run()).toBe(1)
        on("2027-01-02")
        expect(await run()).toBe(1)
        expect(await prisma.notification.count({ where: { tenantId: tenant.id, link: "/sales/rental/invoices?view=draft" } })).toBe(1)

        // Checked and issued: the third month comes near the end of January
        await issueRentalInvoice(tenant.id, jan.id)
        on("2027-01-29")
        expect(await run()).toBe(1)
        const [feb] = await drafts()
        expect(feb).toMatchObject({ rentalPrevInvoiceId: jan.id })
        expect(feb.rentalTo!.toISOString().slice(0, 10)).toBe("2027-02-28")
        expect(serials(feb.items[0].description)).toBe("S/N: PJ100, PJ101 (2)")
        await issueRentalInvoice(tenant.id, feb.id)
        expect(await prisma.invoice.count({ where: { tenantId: tenant.id, kind: "RENTAL", rentalPrevInvoiceId: { not: null } } })).toBe(2) // January and February

        // Both units back in February: no fourth month
        const hires = await prisma.rentalHire.findMany({ where: { tenantId: tenant.id, returnedAt: null }, select: { assetId: true } })
        await receiveRentalUnits(tenant.id, { returnDate: "2027-02-10", units: hires.map((h) => ({ assetId: h.assetId, condition: "GOOD" as const })) })
        on("2027-02-27")
        expect(await run()).toBe(0)
        expect(await prisma.systemLog.count({ where: { message: { contains: `tenantId=${tenant.id}` } } })).toBe(0)
    })
})
