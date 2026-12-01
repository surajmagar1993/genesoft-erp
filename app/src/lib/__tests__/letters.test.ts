import { describe, expect, it } from "vitest"
import { STARTER_TEMPLATES, fieldLabel, fillLetter, parseLetter, tokensIn } from "@/lib/letters"

describe("letters", () => {
    it("finds fields once each and labels typed-in ones", () => {
        expect(tokensIn("{employeeName} {noticePeriod} {employeeName} {9bad} {}")).toEqual(["employeeName", "noticePeriod"])
        expect([fieldLabel("joiningDate"), fieldLabel("noticePeriod")]).toEqual(["Joining date", "Notice period"])
    })

    it("fills in one pass and lists what is still empty", () => {
        const r = fillLetter("Dear {employeeName}, notice {noticePeriod}.", { employeeName: "{noticePeriod}", noticePeriod: " " })
        expect(r.text).toBe("Dear {noticePeriod}, notice {noticePeriod}.")
        expect(r.missing).toEqual(["noticePeriod"])
        expect(fillLetter("Hi {firstName}", { firstName: "Asha" })).toEqual({ text: "Hi Asha", missing: [] })
    })

    it("draws headings, paragraphs with line breaks, bullets and bold", () => {
        expect(parseLetter("## To whom\n\nLine one\nLine **two**\n- a\n- **b**\nafter")).toEqual([
            { t: "h", text: "To whom" },
            { t: "p", lines: [[{ bold: false, text: "Line one" }], [{ bold: false, text: "Line " }, { bold: true, text: "two" }]] },
            { t: "ul", items: [[{ bold: false, text: "a" }], [{ bold: true, text: "b" }]] },
            { t: "p", lines: [[{ bold: false, text: "after" }]] },
        ])
    })

    it("starter templates use only fields, no invented company facts", () => {
        for (const t of STARTER_TEMPLATES) {
            expect(t.body).toContain("{letterDate}")
            expect(t.body).not.toMatch(/\d{2,}/) // no numbers, amounts or dates written in
        }
    })
})
