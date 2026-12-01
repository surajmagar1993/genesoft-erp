import { describe, expect, it, vi } from "vitest"
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/lib/attendance", () => ({ businessToday: async () => ({ today: "2026-01-01" }) }))
vi.mock("@/lib/error-reporting", () => ({ reportCaught: async () => {} }))
import { billLineTotals, nextRunAfter } from "@/lib/recurring-purchases"

describe("recurring bills and expenses", () => {
    it("moves to the next run day on calendar days", () => {
        expect(nextRunAfter("2026-01-28", "WEEKLY")).toBe("2026-02-04")
        expect(nextRunAfter("2026-12-25", "BIWEEKLY")).toBe("2027-01-08")
        expect(nextRunAfter("2026-01-31", "MONTHLY")).toBe("2026-02-28")
        expect(nextRunAfter("2028-01-31", "MONTHLY")).toBe("2028-02-29")
        expect(nextRunAfter("2026-11-30", "QUARTERLY")).toBe("2027-02-28")
        expect(nextRunAfter("2026-08-31", "BIANNUALLY")).toBe("2027-02-28")
        expect(nextRunAfter("2028-02-29", "ANNUALLY")).toBe("2029-02-28")
    })
    it("totals bill lines like a bill", () => {
        expect(billLineTotals([{ description: "Rent", quantity: 1, unitPrice: 1000, taxPercent: 5 }, { description: "Parking", quantity: 2, unitPrice: 50, taxPercent: 0 }])).toMatchObject({ subtotal: 1100, taxAmount: 50, total: 1150 })
    })
})
