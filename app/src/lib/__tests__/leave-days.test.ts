import { describe, expect, it } from "vitest"
import { countLeaveDays, parseLeaveDate } from "../leave-days"

describe("leave days", () => {
    const d = (s: string) => parseLeaveDate(s)!
    it("counts every calendar day, both ends included (payroll counts the same way until Step 3)", () => {
        expect(countLeaveDays(d("2026-11-30"), d("2026-11-30"))).toBe(1)
        expect(countLeaveDays(d("2026-11-27"), d("2026-11-30"))).toBe(4)
        expect(countLeaveDays(d("2026-11-28"), d("2026-11-28"))).toBe(1) // a Saturday can be taken
        expect(countLeaveDays(d("2026-12-31"), d("2027-01-01"))).toBe(2)
        expect(countLeaveDays(d("2026-12-02"), d("2026-12-01"))).toBe(0)
    })
    it("a half day is 0.5 on one day, else nothing", () => {
        expect(countLeaveDays(d("2026-11-30"), d("2026-11-30"), true)).toBe(0.5)
        expect(countLeaveDays(d("2026-11-30"), d("2026-12-01"), true)).toBe(0)
    })
    it("rejects dates that don't exist", () => {
        expect(parseLeaveDate("2026-02-30")).toBeNull()
        expect(parseLeaveDate("30/11/2026")).toBeNull()
    })
})

import { allowanceSoFar, legacyTypeFor } from "../leave-days"

describe("leave type rules", () => {
    it("monthly allowances build up a twelfth per month started, in half days; yearly ones are all there", () => {
        const today = new Date("2026-03-15T00:00:00Z")
        expect(allowanceSoFar({ yearlyDays: 12, accrual: "MONTHLY" }, 2026, today)).toBe(3)
        expect(allowanceSoFar({ yearlyDays: 15, accrual: "MONTHLY" }, 2026, today)).toBe(3.5)
        expect(allowanceSoFar({ yearlyDays: 15, accrual: "MONTHLY" }, 2025, today)).toBe(15)
        expect(allowanceSoFar({ yearlyDays: 12, accrual: "YEARLY" }, 2026, today)).toBe(12)
    })
    it("payroll's marker follows paid/unpaid first", () => {
        expect(legacyTypeFor({ legacyType: "UNPAID", isPaid: true })).toBe("CASUAL")
        expect(legacyTypeFor({ legacyType: "SICK", isPaid: false })).toBe("UNPAID")
        expect(legacyTypeFor({ legacyType: "SICK", isPaid: true })).toBe("SICK")
        expect(legacyTypeFor({ legacyType: null, isPaid: false })).toBe("UNPAID")
    })
})
