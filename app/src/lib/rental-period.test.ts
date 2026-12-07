import { describe, expect, it } from "vitest"
import { compressSerials, isDay, nextRentalPeriod, periodDays, rentalLineDescription, rentalLineParts, rentalPeriodEnd } from "./rental-period"

describe("rental periods", () => {
    it("a month runs to the day before the same date next month; a week is 7 days; custom as typed", () => {
        expect(rentalPeriodEnd("MONTH", "2026-12-01")).toBe("2026-12-31")
        expect(rentalPeriodEnd("MONTH", "2026-12-15")).toBe("2027-01-14")
        expect(rentalPeriodEnd("MONTH", "2027-01-31")).toBe("2027-02-28") // February has no 31st: to its end
        expect(rentalPeriodEnd("MONTH", "2028-01-30")).toBe("2028-02-29") // leap year
        expect(rentalPeriodEnd("MONTH", "2027-01-28")).toBe("2027-02-27")
        expect(rentalPeriodEnd("WEEK", "2026-12-29")).toBe("2027-01-04")
        expect(rentalPeriodEnd("CUSTOM", "2026-12-01", "2026-12-10")).toBe("2026-12-10")
        expect(() => rentalPeriodEnd("CUSTOM", "2026-12-10", "2026-12-01")).toThrow(/before its start/)
        expect(() => rentalPeriodEnd("CUSTOM", "2026-12-10")).toThrow(/end date/)
        expect(() => rentalPeriodEnd("MONTH", "2026-02-30")).toThrow(/start date/)
        expect(periodDays("2026-12-01", "2026-12-31")).toBe(31)
    })

    it("the next period starts the day after and keeps the kind and length", () => {
        expect(nextRentalPeriod("MONTH", "2026-12-01", "2026-12-31")).toEqual({ from: "2027-01-01", to: "2027-01-31" })
        expect(nextRentalPeriod("MONTH", "2027-01-31", "2027-02-28")).toEqual({ from: "2027-03-01", to: "2027-03-31" })
        expect(nextRentalPeriod("WEEK", "2026-12-01", "2026-12-07")).toEqual({ from: "2026-12-08", to: "2026-12-14" })
        expect(nextRentalPeriod("CUSTOM", "2026-12-01", "2026-12-10")).toEqual({ from: "2026-12-11", to: "2026-12-20" })
    })
})

describe("serial numbers in the line description", () => {
    it("runs of three or more become ranges, in any order; others are listed", () => {
        const twenty = Array.from({ length: 20 }, (_, i) => `SN${1000 + i}`).reverse()
        expect(compressSerials(twenty)).toBe("SN1000–SN1019")
        expect(compressSerials(["A7", "A1", "A2", "A3", "B9", "X-1", "A5"])).toBe("A1–A3, A5, A7, B9, X-1")
        expect(compressSerials(["A01", "A02"])).toBe("A01, A02")
        expect(compressSerials(["A09", "A010", "A011"])).toBe("A09, A010, A011") // different widths aren't one run
    })

    it("prints name, period and units; per-day wording only for custom", () => {
        const units = [
            ...Array.from({ length: 20 }, (_, i) => ({ serialNumber: `SN${1000 + i}`, assetCode: `AST-${i}` })),
            { serialNumber: null, assetCode: "AST-099" },
        ]
        expect(rentalLineDescription({ name: "Laptop i5 16 GB ", from: "2026-12-01", to: "2026-12-31", units })).toBe(
            "Laptop i5 16 GB\nRental 1 Dec 2026 – 31 Dec 2026\nS/N: SN1000–SN1019 (20)\nUnit codes: AST-099"
        )
        expect(rentalLineDescription({ name: "Drill", from: "2026-12-01", to: "2026-12-10", units: [{ serialNumber: "D1", assetCode: "A" }], perDay: { rate: "150.00" } })).toBe(
            "Drill\nRental 1 Dec 2026 – 10 Dec 2026 (10 days at 150.00 a day)\nS/N: D1"
        )
        // The line's own description sits under the name and is read back for the next period
        const text = rentalLineDescription({ name: "Laptop", details: " Core i5, 16 GB RAM\r\nRental 2026 model \n", from: "2026-12-01", to: "2026-12-31", units: [{ serialNumber: "L1", assetCode: "A" }] })
        expect(text).toBe("Laptop\nCore i5, 16 GB RAM\nRental 2026 model\nRental 1 Dec 2026 – 31 Dec 2026\nS/N: L1")
        expect(rentalLineParts(text)).toEqual({ name: "Laptop", details: "Core i5, 16 GB RAM\nRental 2026 model" })
        expect(rentalLineParts("Drill\nRental 1 Dec 2026 – 10 Dec 2026 (10 days at 150.00 a day)\nS/N: D1")).toEqual({ name: "Drill", details: "" })
    })
    it("isDay answers false for days that don't exist, without throwing", () => {
        expect(isDay("2026-12-31")).toBe(true)
        expect(isDay("2026-12-32")).toBe(false)
        expect(isDay("2026-02-30")).toBe(false)
        expect(isDay("2026-13-01")).toBe(false)
    })
})
