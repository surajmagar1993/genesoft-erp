import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { auNumberForInvoiceDate, nextInvoiceNumber } from "@/lib/invoice-number"
import { buildTallyExport } from "@/lib/tally-export"
import { createTestTenant } from "./helpers"

describe("Australian invoice numbers follow the invoice date's financial year (QA AU-022)", () => {
    it("30 June and 1 July land in different years, on Sydney's calendar", async () => {
        const { tenant } = await createTestTenant({ country: "AU", currency: "AUD" })
        await prisma.tenant.update({ where: { id: tenant.id }, data: { fiscalYearStart: 7 } })
        expect(await nextInvoiceNumber(tenant.id, "TAX_INVOICE", new Date(), "2027-06-30")).toBe("INV-2026-27-0001")
        expect(await nextInvoiceNumber(tenant.id, "TAX_INVOICE", new Date(), "2027-07-01")).toBe("INV-2027-28-0001")
        // 30 June 15:00 UTC is already 1 July in Sydney
        expect(await nextInvoiceNumber(tenant.id, "TAX_INVOICE", new Date("2027-06-30T15:00:00Z"))).toBe("INV-2027-28-0001")
        // The form's automatic number from the wrong year is redone; a number in another pattern is kept
        expect(await auNumberForInvoiceDate(tenant.id, "TAX_INVOICE", "INV-2026-27-0001", "2027-07-01")).toBe("INV-2027-28-0001")
        expect(await auNumberForInvoiceDate(tenant.id, "TAX_INVOICE", "INV-2026-27-0001", "2027-06-30")).toBeNull()
        expect(await auNumberForInvoiceDate(tenant.id, "TAX_INVOICE", "SHOP-77", "2027-07-01")).toBeNull()
    })

    it("other countries keep the server's date, as before", async () => {
        const { tenant } = await createTestTenant({ country: "IN", currency: "INR" })
        await prisma.tenant.update({ where: { id: tenant.id }, data: { fiscalYearStart: 4 } })
        const now = new Date(2027, 5, 15) // 15 June 2027, server time
        expect(await nextInvoiceNumber(tenant.id, "TAX_INVOICE", now, "2028-05-01")).toBe("INV-2027-28-0001")
        expect(await auNumberForInvoiceDate(tenant.id, "TAX_INVOICE", "INV-2026-27-0001", "2027-07-01")).toBeNull()
    })

    it("Export to Tally is for Indian businesses only", async () => {
        const { tenant } = await createTestTenant({ country: "AU", currency: "AUD" })
        await expect(buildTallyExport(tenant.id, "2026-07-01", "2026-12-31")).rejects.toThrow(/India only/)
    })
})
