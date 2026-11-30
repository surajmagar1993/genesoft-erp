/** Customer statement for a date range: entries oldest first, each with its running balance (customer page → Statement) */
export interface StatementEntry { date: string; debit: number; credit: number; balance: number }

/** `from`/`to` are yyyy-mm-dd (inclusive, either may be empty); opening = running balance of the last entry before `from` */
export function statementRange<T extends StatementEntry>(oldestFirst: T[], from: string, to: string) {
    const day = (iso: string) => iso.slice(0, 10)
    const before = from ? oldestFirst.filter((e) => day(e.date) < from) : []
    const opening = before.length ? before[before.length - 1].balance : 0
    const shown = oldestFirst.filter((e) => (!from || day(e.date) >= from) && (!to || day(e.date) <= to))
    const closing = shown.length ? shown[shown.length - 1].balance : opening
    const totals = shown.reduce((t, e) => ({ debit: t.debit + e.debit, credit: t.credit + e.credit }), { debit: 0, credit: 0 })
    return { opening, shown, closing, totals }
}
