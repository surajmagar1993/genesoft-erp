import { describe, expect, it } from "vitest"
import { parseStatement, parseStatementAmount, parseStatementDate, suggestMatches } from "./bank-statement"

describe("bank statement import", () => {
    it("reads dates in the chosen order and refuses impossible ones", () => {
        expect(parseStatementDate("02/12/2026", "DMY")).toBe("2026-12-02")
        expect(parseStatementDate("12/02/2026", "MDY")).toBe("2026-12-02")
        expect(parseStatementDate("2026-12-02", "YMD")).toBe("2026-12-02")
        expect(parseStatementDate("02-Dec-26", "DMY")).toBe("2026-12-02")
        expect(parseStatementDate("31/02/2026", "DMY")).toBeNull()
        expect(parseStatementDate("Opening balance", "DMY")).toBeNull()
    })

    it("reads amounts with symbols, brackets and Dr/Cr", () => {
        expect(parseStatementAmount("₹ 1,234.50")).toBe(1234.5)
        expect(parseStatementAmount("(1,234.50)")).toBe(-1234.5)
        expect(parseStatementAmount("1,234.50Dr")).toBe(-1234.5)
        expect(parseStatementAmount("500 Cr")).toBe(500)
        expect(parseStatementAmount("")).toBe(0)
        expect(parseStatementAmount("abc")).toBeNaN()
        expect(parseStatementAmount("-")).toBe(0)
        expect(parseStatementAmount("1.234,50")).toBeNaN() // comma decimals refused, never misread as 1.2345
    })

    it("debit/credit columns, duplicates in one file kept apart, bad rows named", () => {
        const csv = "Date,Narration,Ref,Withdrawal,Deposit,Balance\n01/12/2026,NEFT ACME,UTR1,,1000.00,1000\n02/12/2026,Bank charge,,10,,990\n02/12/2026,Bank charge,,10,,980\nbad,row,,1,,\n"
        const { lines, problems } = parseStatement(csv, { date: "Date", description: "Narration", reference: "Ref", debit: "Withdrawal", credit: "Deposit", balance: "Balance", dateOrder: "DMY" })
        expect(lines.map((l) => [l.date, l.amount, l.balance])).toEqual([["2026-12-01", 1000, 1000], ["2026-12-02", -10, 990], ["2026-12-02", -10, 980]])
        expect(new Set(lines.map((l) => l.importKey)).size).toBe(3)
        expect(problems).toEqual(['Row 5: date "bad" isn\'t a DMY date'])
        // The same file again gives the same keys (so a second import skips every line)
        expect(parseStatement(csv, { date: "Date", description: "Narration", reference: "Ref", debit: "Withdrawal", credit: "Deposit", dateOrder: "DMY" }).lines.map((l) => l.importKey)).toEqual(lines.map((l) => l.importKey))
    })

    it("suggests same-amount entries, a matching reference first, then the nearest date", () => {
        const c = (journalId: string, date: string, amount: number, reference: string | null = null) => ({ journalId, date, amount, reference, narration: "" })
        const got = suggestMatches({ date: "2026-12-05", amount: -500, description: "UPI to Supplier", reference: "BILL-0042" },
            [c("near", "2026-12-04", -500), c("ref", "2026-11-28", -500, "BILL-0042"), c("far", "2026-11-01", -500), c("other", "2026-12-05", 500)])
        expect(got.map((g) => g.journalId)).toEqual(["ref", "near"])
    })
})
