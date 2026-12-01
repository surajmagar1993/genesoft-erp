import { describe, expect, it } from "vitest"
import { dueDateFor, parseDefaultTerms, parsePaymentTerms, termsForDates } from "../payment-terms"

describe("dueDateFor", () => {
    it("adds net days across months and years", () => {
        expect(dueDateFor("NET_30", "2026-12-15")).toBe("2027-01-14")
        expect(dueDateFor("NET_15", "2026-02-20")).toBe("2026-03-07")
        expect(dueDateFor("NET_45", "2026-01-01")).toBe("2026-02-15")
        expect(dueDateFor("NET_60", "2028-01-01")).toBe("2028-03-01") // leap year
    })
    it("handles due on receipt and month ends", () => {
        expect(dueDateFor("DUE_ON_RECEIPT", "2026-12-01")).toBe("2026-12-01")
        expect(dueDateFor("END_OF_MONTH", "2028-02-10")).toBe("2028-02-29")
        expect(dueDateFor("END_OF_MONTH", "2026-12-31")).toBe("2026-12-31")
        expect(dueDateFor("END_OF_NEXT_MONTH", "2026-01-31")).toBe("2026-02-28")
        expect(dueDateFor("END_OF_NEXT_MONTH", "2026-12-05")).toBe("2027-01-31")
    })
    it("gives nothing for Custom or a bad date", () => {
        expect(dueDateFor("CUSTOM", "2026-12-01")).toBeNull()
        expect(dueDateFor("NET_30", "")).toBeNull()
        expect(dueDateFor("NET_30", "2026-02-30")).toBeNull()
    })
})

describe("termsForDates", () => {
    it("finds the terms behind two dates, preferring the chosen one", () => {
        expect(termsForDates("2026-12-01", "2026-12-31")).toBe("NET_30")
        // 2026-12-31 is both Net 30 and end of month from 1 Dec: keep what the person chose
        expect(termsForDates("2026-12-01", "2026-12-31", "END_OF_MONTH")).toBe("END_OF_MONTH")
        expect(termsForDates("2026-12-01", "2026-12-20")).toBe("CUSTOM")
    })
})

describe("parsePaymentTerms", () => {
    it("accepts only known codes", () => {
        expect(parsePaymentTerms("NET_30")).toBe("NET_30")
        expect(parsePaymentTerms("Net 30")).toBeNull()
        expect(parsePaymentTerms(null)).toBeNull()
    })
})

describe("parseDefaultTerms", () => {
    it("never gives Custom: a typed date can't be a customer's or the business's default", () => {
        expect(parseDefaultTerms("NET_45")).toBe("NET_45")
        expect(parseDefaultTerms("CUSTOM")).toBeNull()
    })
})
