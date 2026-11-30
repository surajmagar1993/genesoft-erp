import { describe, expect, it } from "vitest"
import { attendancePeriod, localDay, weekStart } from "../attendance-days"

describe("attendance days", () => {
    it("knows the business's day and the week's Monday", () => {
        expect(localDay(new Date("2026-11-29T20:00:00Z"), "Asia/Kolkata")).toBe("2026-11-30") // 01:30 IST
        expect(localDay(new Date("2026-11-29T20:00:00Z"), "UTC")).toBe("2026-11-29")
        expect(weekStart("2026-12-03")).toBe("2026-11-30")
        expect(weekStart("2026-11-30")).toBe("2026-11-30")
        expect(weekStart("2026-12-06")).toBe("2026-11-30")
    })
    it("labels each day and adds up payable days like payroll", () => {
        const row = (date: string, status: string, hours: number | null = 8) => ({ date, status, checkIn: null, checkOut: null, hours, breakMinutes: 0 })
        const { days, summary } = attendancePeriod("2026-11-30", "2026-12-06", {
            rows: [row("2026-11-30", "PRESENT"), row("2026-12-01", "LATE", 7), row("2026-12-02", "HALF_DAY", 4), row("2026-12-03", "ABSENT", null)],
            leaves: [{ start: "2026-12-04", end: "2026-12-04", days: 1, paid: false, name: "Unpaid leave" }],
            calendar: { weekend: [0, 6], holidays: new Set() },
            holidayNames: new Map(),
            today: "2026-12-05",
        })
        expect(days.map((d) => d.kind)).toEqual(["PRESENT", "LATE", "HALF_DAY", "ABSENT", "LEAVE", "WEEKEND", "WEEKEND"])
        expect(summary).toEqual({ days: 7, weekends: 2, holidays: 0, present: 2.5, paidLeave: 0, unpaidLeave: 1, absent: 1.5, payable: 4.5, hours: 19 })
    })
    it("shows holidays, half-day leave, days not marked and days to come", () => {
        const { days, summary } = attendancePeriod("2026-12-24", "2026-12-28", {
            rows: [{ date: "2026-12-24", status: "PRESENT", checkIn: null, checkOut: null, hours: 4, breakMinutes: 15 }],
            leaves: [{ start: "2026-12-24", end: "2026-12-24", days: 0.5, paid: true, name: "Casual leave" }],
            calendar: { weekend: [0, 6], holidays: new Set(["2026-12-25"]) },
            holidayNames: new Map([["2026-12-25", "Christmas Day"]]),
            today: "2026-12-27",
        })
        expect(days.map((d) => [d.kind, d.label])).toEqual([["PRESENT", "Casual leave"], ["HOLIDAY", "Christmas Day"], ["WEEKEND", null], ["WEEKEND", null], ["UPCOMING", null]])
        expect(summary).toMatchObject({ holidays: 1, paidLeave: 0.5, payable: 5 })
    })
})
