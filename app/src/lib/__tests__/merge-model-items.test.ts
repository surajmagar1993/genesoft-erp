import { describe, expect, it } from "vitest"
import { mergedSerialStatus, mergeProblem } from "@/lib/merge-model-items"

describe("merging items of one model", () => {
    it("a serial's status comes from its rental unit, else its stock", () => {
        expect(mergedSerialStatus({ stockQty: 0, unitStatus: "RENTED" })).toBe("ALLOCATED")
        expect(mergedSerialStatus({ stockQty: 1, unitStatus: "MAINTENANCE" })).toBe("MAINTENANCE")
        expect(mergedSerialStatus({ stockQty: 0, unitStatus: "AVAILABLE" })).toBe("AVAILABLE")
        expect(mergedSerialStatus({ stockQty: 1, unitStatus: null })).toBe("AVAILABLE")
        expect(mergedSerialStatus({ stockQty: 0, unitStatus: null })).toBe("SOLD")
    })
    it("only items that are one unit each with their own serial are merged", () => {
        const ok = (serialNo: string) => ({ name: "Laptop", serialNo, stockQty: 1, unitSerials: [serialNo] })
        expect(mergeProblem([ok("A"), ok("B")])).toBeNull()
        expect(mergeProblem([ok("A")])).toBe("only one item")
        expect(mergeProblem([ok("A"), { ...ok("B"), serialNo: null, stockQty: 3 }])).toMatch(/no serial number and 3 in stock/)
        expect(mergeProblem([ok("A"), { ...ok("B"), stockQty: 2 }])).toMatch(/2 in stock/)
        expect(mergeProblem([ok("A"), ok("a")])).toMatch(/two items/)
        expect(mergeProblem([ok("A"), { ...ok("B"), unitSerials: ["C"] }])).toMatch(/rental unit with serial C/)
    })
})
