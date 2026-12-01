import { describe, expect, it } from "vitest"
import { ageingBuckets, bucketIndex, daysBetween, isYmd, parseAgeingStep } from "@/lib/ageing"

describe("ageing", () => {
    it("labels 15- and 30-day steps", () => {
        expect(ageingBuckets(15)).toEqual(["Current", "1–15", "16–30", "31–45", "Over 45"])
        expect(ageingBuckets(30)).toEqual(["Current", "1–30", "31–60", "61–90", "Over 90"])
        expect(parseAgeingStep("30")).toBe(30)
        expect(parseAgeingStep("x")).toBe(15)
    })
    it("puts days past due in the right column, edges included", () => {
        expect([-5, 0, 1, 15, 16, 30, 31, 45, 46, 400].map((d) => bucketIndex(d, 15))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4])
        expect([1, 30, 31, 90, 91].map((d) => bucketIndex(d, 30))).toEqual([1, 1, 2, 3, 4])
    })
    it("counts calendar days across months, years and leap days", () => {
        expect(daysBetween("2026-11-30", "2026-12-01")).toBe(1)
        expect(daysBetween("2027-12-31", "2028-03-01")).toBe(61)
        expect(daysBetween("2026-12-10", "2026-12-01")).toBe(-9)
        expect(isYmd("2026-02-30")).toBe(false)
        expect(isYmd("2028-02-29")).toBe(true)
        expect(isYmd("2026-12-1")).toBe(false)
    })
})
