import { describe, expect, it } from "vitest"
import { daysOverdue } from "./invoice-status"

describe("daysOverdue", () => {
    const now = new Date("2026-11-29T15:00:00Z")
    it("counts whole days past the due date for unpaid invoices", () => {
        expect(daysOverdue("2026-11-26T00:00:00.000Z", "SENT", now)).toBe(3)
        expect(daysOverdue("2026-11-28T00:00:00.000Z", "PARTIALLY_PAID", now)).toBe(1)
    })
    it("is 0 when not due yet, paid, a draft or without a due date", () => {
        expect(daysOverdue("2026-11-29T00:00:00.000Z", "SENT", now)).toBe(0)
        expect(daysOverdue("2026-12-05T00:00:00.000Z", "SENT", now)).toBe(0)
        expect(daysOverdue("2026-11-01T00:00:00.000Z", "PAID", now)).toBe(0)
        expect(daysOverdue("2026-11-01T00:00:00.000Z", "DRAFT", now)).toBe(0)
        expect(daysOverdue(null, "SENT", now)).toBe(0)
    })
})
