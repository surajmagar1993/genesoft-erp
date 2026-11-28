import { describe, expect, it } from "vitest"
import { amountInWords } from "@/lib/amount-words"

describe("amount in words", () => {
    it("uses lakh and crore for rupees", () => {
        expect(amountInWords(1_250_000.5, "INR")).toBe("Twelve Lakh Fifty Thousand Rupees and Fifty Paise Only")
        expect(amountInWords(1_500_000_000, "INR")).toBe("One Hundred Fifty Crore Rupees Only")
    })

    it("uses million and the currency's own names elsewhere", () => {
        expect(amountInWords(1_250_000, "GBP")).toBe("One Million Two Hundred Fifty Thousand Pounds Only")
        expect(amountInWords(105.07, "AED")).toBe("One Hundred Five Dirhams and Seven Fils Only")
        expect(amountInWords(0, "USD")).toBe("Zero Dollars Only")
    })

    it("never shows 100 cents", () => {
        expect(amountInWords(1.999, "USD")).toBe("Two Dollars Only")
    })
})
