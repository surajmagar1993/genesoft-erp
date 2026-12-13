import { describe, expect, it } from "vitest"
import { normalizePhone, phoneProblem } from "@/lib/phone"
import { abnProblem, formatAbn } from "@/lib/australia-tax-engine"

describe("Australian phone numbers (QA AU-001..005)", () => {
    it("drops the domestic 0 typed after +61", () => {
        expect(normalizePhone("+61 0491 570 006")).toBe("+61 491 570 006")
        expect(normalizePhone("+61 491570006")).toBe("+61 491 570 006")
        expect(normalizePhone("+61 (03) 5550 1234")).toBe("+61 3 5550 1234")
    })
    it("leaves other countries and impossible numbers as typed", () => {
        expect(normalizePhone("+91 98765 43210")).toBe("+91 98765 43210")
        expect(normalizePhone("+44 020 7946 0018")).toBe("+44 020 7946 0018")
        expect(normalizePhone("+61 49")).toBe("+61 49")
        expect(normalizePhone(null)).toBeNull()
    })
    it("still refuses letters and wrong lengths", () => {
        expect(phoneProblem("+61 abc")).not.toBeNull()
        expect(phoneProblem("+61 49")).not.toBeNull()
        expect(phoneProblem("+61 4915700061234")).not.toBeNull()
    })
})

describe("ABN (QA AU-006..008)", () => {
    it("accepts a valid ABN with or without spaces and formats it", () => {
        expect(abnProblem("51 824 753 556")).toBeNull()
        expect(abnProblem("51824753556")).toBeNull()
        expect(formatAbn("51824753556")).toBe("51 824 753 556")
        expect(abnProblem("")).toBeNull()
    })
    it("refuses a bad checksum, wrong length, letters and a leading zero", () => {
        expect(abnProblem("32 123 456 789")).toMatch(/isn't valid/)
        expect(abnProblem("5182475355")).toMatch(/11 digits/)
        expect(abnProblem("518247535566")).toMatch(/11 digits/)
        expect(abnProblem("ABCDEFGHIJK")).toMatch(/digits only/)
        expect(abnProblem("01824753556")).toMatch(/isn't valid/)
    })
})

import { auLeaveShare, cappedEarnings, hoursPerWeekProblem, isAuFdvLeave, superCapFor, paydaySuperDue, superFor, superGuaranteeRate, superStatus } from "@/lib/australia-payroll"

describe("Australian super and leave rules (QA AU-024 to AU-028)", () => {
    it("super guarantee is 12% from 1 July 2025, in cents", () => {
        expect(superGuaranteeRate("2026-07-31")).toBe(12)
        expect(superGuaranteeRate("2025-06-30")).toBe(11.5)
        expect(superFor(6000, 12)).toBe(720)
        expect(superFor(1234.56, 12)).toBe(148.15)
        expect(superFor(-5, 12)).toBe(0)
    })

    it("maximum super contribution base: yearly from July 2026, per quarter before", () => {
        const fy = superCapFor(2026, 9)
        expect(fy.base).toBe(270830)
        expect(fy.months).toEqual([[2026, 7], [2026, 8], [2026, 9]])
        expect(superCapFor(2027, 3).months).toHaveLength(9) // July 2026 to March 2027
        const q = superCapFor(2026, 5)
        expect(q.base).toBe(62500)
        expect(q.months).toEqual([[2026, 4], [2026, 5]])
        expect(superCapFor(2025, 3)).toEqual({ base: 65070, months: [[2025, 1], [2025, 2], [2025, 3]] })
        expect(cappedEarnings(100000, 200000, 270830)).toBe(70830)
        expect(cappedEarnings(100000, 300000, 270830)).toBe(0)
        expect(cappedEarnings(5000, 0, 270830)).toBe(5000)
    })

    it("payday super is due 7 business days after payday, skipping weekends and holidays", () => {
        expect(paydaySuperDue("2026-07-31")).toBe("2026-08-11") // Friday payday
        expect(paydaySuperDue("2026-07-31", new Set(["2026-08-03"]))).toBe("2026-08-12")
        expect(superStatus(720, "2026-08-11", null, "2026-08-11")).toBe("DUE")
        expect(superStatus(720, "2026-08-11", null, "2026-08-12")).toBe("OVERDUE")
        expect(superStatus(720, "2026-08-11", "2026-08-11", "2026-09-01")).toBe("ON_TIME")
        expect(superStatus(720, "2026-08-11", "2026-08-12", "2026-09-01")).toBe("LATE")
        expect(superStatus(0, "2026-08-11", null, "2026-09-01")).toBe("NONE")
    })

    it("leave accrues pro rata to 38 hours for part time, not at all for casuals", () => {
        expect(auLeaveShare("FULL_TIME", null)).toBe(1)
        expect(auLeaveShare("PART_TIME", 19)).toBe(0.5)
        expect(auLeaveShare("CASUAL", 20)).toBe(0)
        expect([isAuFdvLeave(" fdv "), isAuFdvLeave("PCL")]).toEqual([true, false])
        expect(hoursPerWeekProblem("PART_TIME", null)).toMatch(/part-time/)
        expect(hoursPerWeekProblem("PART_TIME", 38)).toMatch(/under 38/)
        expect(hoursPerWeekProblem("PART_TIME", 22.5)).toBeNull()
        expect(hoursPerWeekProblem("FULL_TIME", null)).toBeNull()
        expect(hoursPerWeekProblem("CASUAL", 0)).toMatch(/more than 0/)
    })
})
