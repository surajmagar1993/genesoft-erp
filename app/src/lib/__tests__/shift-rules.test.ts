import { describe, expect, it } from "vitest"
import { shiftHours, shiftMarks, shiftWindow } from "../shift-rules"

const day = { startTime: "09:00", endTime: "18:00", graceMinutes: 10, breakMinutes: 60, halfDayBelowHours: 4 }
const night = { startTime: "22:00", endTime: "06:00", graceMinutes: 0, breakMinutes: 30, halfDayBelowHours: null }
const ist = (s: string) => new Date(`${s}+05:30`)

describe("shift rules", () => {
    it("knows when a shift runs, including one past midnight, and its planned hours", () => {
        expect(shiftWindow(day, "2026-12-01", "Asia/Kolkata")).toEqual({ start: ist("2026-12-01T09:00:00"), end: ist("2026-12-01T18:00:00") })
        expect(shiftWindow(night, "2026-12-01", "Asia/Kolkata").end).toEqual(ist("2026-12-02T06:00:00"))
        expect(shiftHours(day)).toBe(8)
        expect(shiftHours(night)).toBe(7.5)
    })
    it("marks late after the grace period, early before it, and half days below the mark", () => {
        const m = (inT: string, outT: string | null, hours: number | null) => shiftMarks(day, "2026-12-01", "Asia/Kolkata", { checkIn: ist(`2026-12-01T${inT}:00`), checkOut: outT ? ist(`2026-12-01T${outT}:00`) : null, hours })
        expect(m("09:10", "18:00", 7.8)).toEqual({ lateMinutes: 0, earlyMinutes: 0, status: "PRESENT" }) // within grace
        expect(m("09:25", null, null)).toEqual({ lateMinutes: 25, earlyMinutes: null, status: "LATE" })
        expect(m("09:00", "17:30", 7.5)).toEqual({ lateMinutes: 0, earlyMinutes: 30, status: "PRESENT" })
        expect(m("09:00", "12:30", 3.5)).toMatchObject({ status: "HALF_DAY" })
        expect(shiftMarks(null, "2026-12-01", "UTC", { checkIn: new Date(), checkOut: null, hours: 1 })).toEqual({ lateMinutes: null, earlyMinutes: null, status: "PRESENT" })
    })
    it("a night shift's check-out after midnight is on time", () => {
        expect(shiftMarks(night, "2026-12-01", "Asia/Kolkata", { checkIn: ist("2026-12-01T22:00:00"), checkOut: ist("2026-12-02T06:00:00"), hours: 7.5 })).toEqual({ lateMinutes: 0, earlyMinutes: 0, status: "PRESENT" })
    })
})
