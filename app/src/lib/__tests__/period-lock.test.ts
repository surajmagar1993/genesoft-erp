import { describe, expect, it } from "vitest"
import { isLocked, lockDateFrom } from "@/lib/period-lock-rules"

describe("period lock", () => {
    it("reads the lock date from settings", () => {
        expect(lockDateFrom({ books: { lockDate: "2026-03-31" } })).toBe("2026-03-31")
        expect(lockDateFrom({ books: { lockDate: "31/03/2026" } })).toBeNull()
        expect(lockDateFrom(null)).toBeNull()
    })
    it("typed dates are calendar days; on or before the lock date is locked", () => {
        expect(isLocked("2026-03-31", "2026-03-31")).toBe(true)
        expect(isLocked("2026-03-31", "2026-04-01")).toBe(false)
        expect(isLocked("2026-03-31", new Date("2026-03-31T00:00:00Z"), "America/New_York")).toBe(true) // stored day, not shifted
        expect(isLocked(null, "2020-01-01")).toBe(false)
        expect(isLocked("2026-03-31", null)).toBe(false)
    })
    it("a date that can't be read counts as locked; other formats are read", () => {
        expect(isLocked("2026-03-31", "not a date")).toBe(true)
        expect(isLocked("2026-03-31", "2026-03-15T10:00:00Z")).toBe(true)
    })
    it("a timestamp is the business's own day", () => {
        // 02:00 on 1 April in India is still 31 March in UTC: open for an Indian business locked up to 31 March
        const now = new Date("2026-03-31T20:30:00Z")
        expect(isLocked("2026-03-31", now, "Asia/Kolkata")).toBe(false)
        expect(isLocked("2026-03-31", now, "UTC")).toBe(true)
        // 20:00 on 31 March in New York is 1 April in UTC: still the locked day there
        expect(isLocked("2026-03-31", new Date("2026-04-01T00:30:00Z"), "America/New_York")).toBe(true)
    })
})
