import { describe, expect, it } from "vitest"
import { cleanSerial, newSerialProblems, serialKey, serialMove, stockFromSerials } from "@/lib/serials"

describe("serial items", () => {
    it("counts only units we hold as stock, per warehouse", () => {
        const { total, byWarehouse } = stockFromSerials([
            { status: "AVAILABLE", warehouseId: "w1" },
            { status: "AVAILABLE", warehouseId: "w1" },
            { status: "MAINTENANCE", warehouseId: "w2" },
            { status: "RETURNED", warehouseId: null },
            { status: "ALLOCATED", warehouseId: "w1" },
            { status: "SOLD", warehouseId: "w1" },
            { status: "DEFECTIVE", warehouseId: "w2" },
        ])
        expect(total).toBe(4)
        expect(byWarehouse.get("w1")).toBe(2)
        expect(byWarehouse.get("w2")).toBe(1)
    })

    it("allows only the moves that make sense", () => {
        expect(serialMove("S1", null, "STOCK_IN")).toEqual({ to: "AVAILABLE" })
        expect(serialMove("S1", "AVAILABLE", "STOCK_IN")).toHaveProperty("problem")
        expect(serialMove("S1", null, "SELL")).toHaveProperty("problem")
        expect(serialMove("S1", "AVAILABLE", "SELL")).toEqual({ to: "SOLD" })
        expect(serialMove("S1", "SOLD", "UNSELL")).toEqual({ to: "AVAILABLE" })
        expect(serialMove("S1", "ALLOCATED", "SELL")).toEqual({ problem: "Serial S1 is on rent" })
        expect(serialMove("S1", "ALLOCATED", "SELL_RENTED")).toEqual({ to: "SOLD" })
        expect(serialMove("S1", "AVAILABLE", "RENT_OUT")).toEqual({ to: "ALLOCATED" })
        expect(serialMove("S1", "ALLOCATED", "RENT_BACK")).toEqual({ to: "AVAILABLE" })
        expect(serialMove("S1", "SOLD", "WRITE_OFF")).toHaveProperty("problem")
        expect(serialMove("S1", "MAINTENANCE", "WRITE_OFF")).toEqual({ to: "DEFECTIVE" })
        expect(serialMove("S1", "DEFECTIVE", "RESTORE")).toEqual({ to: "AVAILABLE" })
        expect(serialMove("S1", "MAINTENANCE", "RENT_OUT")).toHaveProperty("problem")
    })

    it("cleans serials and ignores case when comparing", () => {
        expect(cleanSerial("  PF4X  2101 ")).toBe("PF4X 2101")
        expect(serialKey("pf4x2101")).toBe(serialKey(" PF4X2101"))
    })

    it("refuses blank, repeated, too long and already used serials", () => {
        expect(newSerialProblems(["A1", "B2"], new Set())).toEqual([])
        expect(newSerialProblems([], new Set())).toEqual(["Enter at least one serial number"])
        expect(newSerialProblems(["A1", " a1 "], new Set())).toEqual(["Serial a1 is entered twice"])
        expect(newSerialProblems(["A1"], new Set(["a1"]))).toEqual(["Serial A1 is already in use"])
        expect(newSerialProblems(["  "], new Set())).toEqual(["A serial number is blank"])
        expect(newSerialProblems(["x".repeat(101)], new Set())[0]).toMatch(/longer than 100/)
        expect(newSerialProblems(Array.from({ length: 501 }, (_, i) => `S${i}`), new Set())[0]).toMatch(/At most 500/)
    })
})
