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

    it("follows the Saudi sample's style when asked", () => {
        expect(amountInWords(1587, "SAR", false, true)).toBe("One Thousand, Five Hundred And Eighty-Seven Riyal Only")
        expect(amountInWords(1005.5, "SAR", false, true)).toBe("One Thousand And Five Riyal and Fifty Halala Only")
        expect(amountInWords(2_300_040, "SAR", false, true)).toBe("Two Million, Three Hundred Thousand And Forty Riyal Only")
        // A Saudi business invoicing in another currency keeps that currency's own name
        expect(amountInWords(120, "USD", false, true)).toBe("One Hundred And Twenty Dollars Only")
        // Default style unchanged
        expect(amountInWords(1587, "SAR")).toBe("One Thousand Five Hundred Eighty Seven Riyals Only")
    })
})
