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
    it("skips the business's weekend and holidays when it has set them", () => {
        const cal = { weekend: [0, 6], holidays: new Set(["2026-12-25"]) }
        expect(countLeaveDays(d("2026-12-21"), d("2026-12-27"), false, cal)).toBe(4) // Mon–Sun, Fri 25 a holiday
        expect(countLeaveDays(d("2026-12-26"), d("2026-12-26"), true, cal)).toBe(0) // a Saturday half day
        expect(countLeaveDays(d("2026-12-24"), d("2026-12-24"), true, cal)).toBe(0.5)
        expect(countLeaveDays(d("2026-12-25"), d("2026-12-25"), false, { weekend: [5, 6], holidays: new Set() })).toBe(0) // a Friday in a Fri–Sat week
    })
    it("rejects dates that don't exist", () => {
        expect(parseLeaveDate("2026-02-30")).toBeNull()
        expect(parseLeaveDate("30/11/2026")).toBeNull()
    })
})

import { allowanceFor, leaveBalance, leaveYearOf, legacyTypeFor } from "../leave-days"

describe("leave year and balances", () => {
    const d = (s: string) => new Date(`${s}T00:00:00Z`)
    it("names a leave year by the year it starts in", () => {
        expect(leaveYearOf(d("2026-03-31"), 4)).toBe(2025)
        expect(leaveYearOf(d("2026-04-01"), 4)).toBe(2026)
        expect(leaveYearOf(d("2026-12-31"), 1)).toBe(2026)
    })
    it("gives yearly days at once, monthly ones a twelfth per month started, pro-rated from the joining month", () => {
        const today = d("2026-03-15")
        expect(allowanceFor({ yearlyDays: 12, accrual: "YEARLY" }, 2026, 1, null, today)).toBe(12)
        expect(allowanceFor({ yearlyDays: 12, accrual: "MONTHLY" }, 2026, 1, null, today)).toBe(3)
        expect(allowanceFor({ yearlyDays: 15, accrual: "MONTHLY" }, 2026, 1, null, today)).toBe(3.5)
        expect(allowanceFor({ yearlyDays: 12, accrual: "YEARLY" }, 2026, 1, d("2026-07-10"), d("2026-08-01"))).toBe(6) // Jul–Dec
        expect(allowanceFor({ yearlyDays: 12, accrual: "MONTHLY" }, 2025, 1, null, today)).toBe(12) // a past year: all of it
        expect(allowanceFor({ yearlyDays: 12, accrual: "YEARLY" }, 2027, 1, null, today)).toBe(0) // not started
        // financial year Apr–Mar: in March 2026 we're in leave year 2025, 12 months started
        expect(allowanceFor({ yearlyDays: 12, accrual: "MONTHLY" }, 2025, 4, null, today)).toBe(12)
    })
    it("carries unused days forward up to the limit, year after year, and counts adjustments and pending", () => {
        const t = { yearlyDays: 10, accrual: "YEARLY" as const, carryForwardDays: 5 }
        const o = {
            startMonth: 1, joined: d("2024-01-01"), today: d("2026-06-01"), trackedFrom: 2023,
            taken: [{ year: 2024, status: "APPROVED", days: 2 }, { year: 2025, status: "APPROVED", days: 12 }, { year: 2026, status: "APPROVED", days: 1 }, { year: 2026, status: "PENDING", days: 2 }, { year: 2026, status: "REJECTED", days: 9 }],
            adjustments: [{ year: 2026, days: 1.5 }],
        }
        // 2024: 10 - 2 = 8 left, carry 5 → 2025: 5 + 10 - 12 = 3 left, carry 3 → 2026
        expect(leaveBalance(t, 2026, o)).toEqual({ carried: 3, given: 10, adjusted: 1.5, used: 1, pending: 2, available: 11.5 })
        expect(leaveBalance({ ...t, carryForwardDays: 0 }, 2026, o).carried).toBe(0)
        // no carry from years before the type was set up
        expect(leaveBalance(t, 2026, { ...o, trackedFrom: 2026 }).carried).toBe(0)
        // pending days last year reduce what carries
        expect(leaveBalance(t, 2026, { ...o, taken: [...o.taken, { year: 2025, status: "PENDING", days: 2 }] }).carried).toBe(1)
    })
})


describe("leave type rules", () => {
    it("payroll's marker follows paid/unpaid first", () => {
        expect(legacyTypeFor({ legacyType: "UNPAID", isPaid: true })).toBe("CASUAL")
        expect(legacyTypeFor({ legacyType: "SICK", isPaid: false })).toBe("UNPAID")
        expect(legacyTypeFor({ legacyType: "SICK", isPaid: true })).toBe("SICK")
        expect(legacyTypeFor({ legacyType: null, isPaid: false })).toBe("UNPAID")
    })
})
