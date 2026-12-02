/**
 * Bank statement import and matching rules (Phase 6 Step 6). Pure: no database.
 * Amounts are signed from the business's side: money in (deposit) > 0, money out < 0.
 */
import Papa from "papaparse"
import { roundMoney } from "./gst-engine"

export type DateOrder = "DMY" | "MDY" | "YMD"

/** Which CSV column holds what; saved on the bank account after the first import */
export interface CsvMapping {
    date: string
    description: string
    reference?: string
    /** One signed column ... */
    amount?: string
    /** ... or money out / money in in two columns */
    debit?: string
    credit?: string
    balance?: string
    dateOrder: DateOrder
}

export interface StatementLine {
    date: string // YYYY-MM-DD
    description: string
    reference: string | null
    amount: number
    balance: number | null
    importKey: string
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

/** A statement date as YYYY-MM-DD, or null when it isn't a real date in the given order */
export function parseStatementDate(raw: string, order: DateOrder): string | null {
    const parts = raw.trim().split(/[\s/.\-,]+/).filter(Boolean).slice(0, 3)
    if (parts.length !== 3) return null
    const [a, b, c] = order === "YMD" ? [parts[2], parts[1], parts[0]] : order === "MDY" ? [parts[1], parts[0], parts[2]] : parts
    const day = Number(a)
    const named = MONTHS.indexOf(b.slice(0, 3).toLowerCase())
    const month = named >= 0 ? named + 1 : Number(b)
    let year = Number(c)
    if (/^\d{2}$/.test(c)) year += 2000
    if (!Number.isInteger(day) || !Number.isInteger(month) || !Number.isInteger(year) || year < 1900 || year > 2200) return null
    const d = new Date(Date.UTC(year, month - 1, day))
    if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null
    return d.toISOString().slice(0, 10)
}

/** "1,234.50", "₹ 1,234.50", "(1,234.50)", "1234.50 Dr" → signed number; "" → 0; junk → NaN */
export function parseStatementAmount(raw: string | undefined): number {
    let s = (raw ?? "").trim()
    if (!s || s === "-") return 0
    if (/,\d{1,2}$/.test(s)) return NaN // a comma decimal ("1.234,50") is refused, never misread
    let sign = 1
    if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1) }
    if (/dr\.?$/i.test(s)) { sign = -1; s = s.replace(/dr\.?$/i, "") }
    else if (/cr\.?$/i.test(s)) s = s.replace(/cr\.?$/i, "")
    s = s.replace(/[^\d.\-]/g, "")
    if (!/^-?\d+(\.\d+)?$/.test(s) && !/^-?\.\d+$/.test(s)) return NaN
    return sign * Number(s)
}

export function csvHeaders(text: string): string[] {
    return (Papa.parse<string[]>(text.trim(), { preview: 1, skipEmptyLines: true }).data[0] ?? []).map((h) => h.trim())
}

/** Every row as a statement line; a row that can't be read is reported by its line number, never guessed */
export function parseStatement(text: string, m: CsvMapping): { lines: StatementLine[]; problems: string[] } {
    const parsed = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() })
    const lines: StatementLine[] = []
    const problems: string[] = []
    const seen = new Map<string, number>()
    parsed.data.forEach((row, i) => {
        const at = `Row ${i + 2}`
        const date = parseStatementDate(row[m.date] ?? "", m.dateOrder)
        if (!date) return void problems.push(`${at}: date "${row[m.date] ?? ""}" isn't a ${m.dateOrder} date`)
        const amount = m.amount ? parseStatementAmount(row[m.amount]) : parseStatementAmount(row[m.credit!]) - parseStatementAmount(row[m.debit!])
        if (!Number.isFinite(amount)) return void problems.push(`${at}: the amount can't be read`)
        if (amount === 0) return // headers repeated mid-file, opening-balance rows
        const description = (row[m.description] ?? "").trim().replace(/\s+/g, " ")
        const reference = m.reference ? (row[m.reference] ?? "").trim() || null : null
        const balance = m.balance && (row[m.balance] ?? "").trim() ? parseStatementAmount(row[m.balance]) : null
        const base = [date, amount.toFixed(2), description.toLowerCase(), (reference ?? "").toLowerCase()].join("|")
        const nth = (seen.get(base) ?? 0) + 1 // two identical charges on one day stay two lines
        seen.set(base, nth)
        lines.push({ date, description, reference, amount: roundMoney(amount), balance: balance !== null && Number.isFinite(balance) ? balance : null, importKey: `${base}|${nth}` })
    })
    return { lines, problems }
}

export interface LedgerCandidate {
    journalId: string
    date: string // YYYY-MM-DD
    amount: number // signed, on the bank's ledger account
    reference: string | null
    narration: string
}

/** Ledger entries that could be this statement line: same amount, ranked by a matching reference then the nearest date (within 10 days) */
export function suggestMatches<T extends LedgerCandidate>(line: { date: string; amount: number; description: string; reference: string | null }, candidates: T[]): T[] {
    const text = `${line.description} ${line.reference ?? ""}`.toLowerCase()
    const days = (c: T) => Math.abs(Date.parse(c.date) - Date.parse(line.date)) / 86_400_000
    const refHit = (c: T) => !!c.reference && c.reference.length >= 4 && text.includes(c.reference.toLowerCase())
    return candidates
        .filter((c) => Math.abs(c.amount - line.amount) < 0.005 && (refHit(c) || days(c) <= 10))
        .sort((a, b) => Number(refHit(b)) - Number(refHit(a)) || days(a) - days(b))
}
