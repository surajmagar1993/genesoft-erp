import { describe, expect, it } from "vitest"
import { statementRange } from "../statement-range"

const e = (date: string, debit: number, credit: number, balance: number) => ({ date: `${date}T00:00:00.000Z`, debit, credit, balance })
const entries = [e("2026-01-05", 1000, 0, 1000), e("2026-02-10", 0, 400, 600), e("2026-03-15", 500, 0, 1100), e("2026-04-01", 0, 1100, 0)]

describe("statementRange", () => {
    it("whole history: opening 0, closing is the last balance", () => {
        expect(statementRange(entries, "", "")).toMatchObject({ opening: 0, closing: 0, totals: { debit: 1500, credit: 1500 } })
    })
    it("a range: opening is the balance just before it, both ends inclusive", () => {
        const r = statementRange(entries, "2026-02-10", "2026-03-15")
        expect(r.opening).toBe(1000)
        expect(r.shown.map((x) => x.balance)).toEqual([600, 1100])
        expect(r.closing).toBe(1100)
        expect(r.totals).toEqual({ debit: 500, credit: 400 })
    })
    it("an empty range keeps the opening as its closing", () => {
        expect(statementRange(entries, "2026-03-20", "2026-03-25")).toMatchObject({ opening: 1100, closing: 1100, shown: [] })
    })
})
