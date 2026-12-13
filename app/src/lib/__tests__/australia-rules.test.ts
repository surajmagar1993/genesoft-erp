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
