import { describe, expect, it } from "vitest"
import { nextStages, stageProblem } from "../recruitment-rules"

describe("recruitment pipeline", () => {
    it("moves forward, can reject at any open stage, reconsider a rejection, and hires only through Make employee", () => {
        expect(nextStages("APPLIED")).toEqual(["SCREENING", "INTERVIEWING", "REJECTED"])
        expect(stageProblem("INTERVIEWING", "OFFERED")).toBeNull()
        expect(stageProblem("OFFERED", "HIRED")).toMatch(/Make employee/)
        expect(stageProblem("HIRED", "REJECTED")).toMatch(/can't move/)
        expect(stageProblem("SCREENING", "APPLIED")).toMatch(/can't move/)
        expect(stageProblem("REJECTED", "SCREENING")).toBeNull()
    })
})
