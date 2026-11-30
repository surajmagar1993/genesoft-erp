import { describe, expect, it } from "vitest"
import { nextCycleStatus, ratingProblem, weightedProgress, weightProblem } from "../performance-rules"

describe("performance rules", () => {
    it("ratings are 1–5 in half steps", () => {
        expect(ratingProblem(4.5)).toBeNull()
        expect(ratingProblem(0)).toMatch(/1 to 5/)
        expect(ratingProblem(3.3)).toMatch(/half steps/)
        expect(ratingProblem("x", "Self rating")).toMatch(/^Self rating/)
    })
    it("cycles move forward one step; goal weights stay within 100; progress is weighted", () => {
        expect(nextCycleStatus("PLANNING")).toBe("ACTIVE")
        expect(nextCycleStatus("COMPLETED")).toBeNull()
        expect(weightProblem([40, 40], 20)).toBeNull()
        expect(weightProblem([40, 40], 30)).toMatch(/110.*20 left/)
        expect(weightProblem([], 0)).toMatch(/1 to 100/)
        expect(weightedProgress([{ weightage: 75, progress: 100 }, { weightage: 25, progress: 0 }])).toBe(75)
        expect(weightedProgress([])).toBeNull()
    })
})
