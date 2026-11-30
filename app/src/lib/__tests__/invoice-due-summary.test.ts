import { describe, expect, it } from "vitest"
import { dueBucket } from "../invoice-due-summary"

describe("dueBucket", () => {
    const today = new Date("2026-11-30T18:00:00Z")
    it("sorts due dates into overdue, today, within 30 days", () => {
        expect(dueBucket(new Date("2026-11-29T00:00:00Z"), today)).toBe("overdue")
        expect(dueBucket(new Date("2026-11-30T00:00:00Z"), today)).toBe("today")
        expect(dueBucket(new Date("2026-12-30T00:00:00Z"), today)).toBe("soon")
        expect(dueBucket(new Date("2026-12-31T00:00:00Z"), today)).toBeNull()
        expect(dueBucket(null, today)).toBeNull()
    })
})
