"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { nextSequence } from "@/lib/sequence"
import { assertOpenPeriodIn } from "@/lib/period-lock"
import { getTenantDefaults } from "@/lib/tenant-defaults"
import { isUuid } from "@/lib/utils"
import { roundMoney } from "@/lib/gst-engine"
import { csvHeaders, parseStatement, suggestMatches, type CsvMapping, type LedgerCandidate } from "@/lib/bank-statement"
import { createExpense } from "./expenses"

/**
 * Bank reconciliation (Phase 6 Step 6). A bank account is tied to a ledger account; its statement
 * lines are matched to POSTED journals on that ledger account, so payments in and out, bill payments,
 * expenses, refunds and payroll are all found the same way.
 * Viewing: Finance VIEW. Importing and matching: Finance EDIT. Bank accounts, transfers, finishing,
 * reopening and deleting statements: Finance FULL.
 */
const MODULE = "finance" as const
const PATH = "/finance/bank-reconciliation"
const MAX_CSV = 1_000_000
const DONE = ["MATCHED", "RECONCILED"] as const

const ymd = (d: Date) => d.toISOString().slice(0, 10)
const money = (n: unknown) => roundMoney(Number(n))
const dayAfter = (d: Date) => new Date(d.getTime() + 86_400_000)
/** Stored as a size plus DEPOSIT/WITHDRAWAL (rows from before this rebuild too); signed here: money out < 0 */
const signed = (t: { amount: unknown; type: string }) => money(t.type === "WITHDRAWAL" ? -Math.abs(Number(t.amount)) : Math.abs(Number(t.amount)))

export interface BankAccountRow { id: string; accountName: string; bankName: string; accountNumber: string; ledger: { id: string; code: string; name: string } | null; csvMapping: CsvMapping | null; openLines: number }
export interface StatementRow { id: string; number: string; start: string; end: string; opening: number; closing: number; status: string; lines: number; open: number }
export interface MatchInfo { journalId: string; entryNumber: string; date: string; reference: string | null; narration: string }
export interface LineRow { id: string; date: string; description: string; reference: string | null; amount: number; status: string; match: MatchInfo | null; suggestions: MatchInfo[] }
export interface BankingPage {
    accounts: BankAccountRow[]
    ledgerAccounts: { id: string; code: string; name: string; type: string }[]
    account: BankAccountRow | null
    statements: StatementRow[]
    statement: (StatementRow & { linesTotal: number; difference: number; ledgerBalance: number; uncleared: number; unclearedCount: number }) | null
    lines: LineRow[]
    candidates: (MatchInfo & { amount: number })[]
    currency: string
}

async function ownAccount(db: Prisma.TransactionClient | typeof prisma, tenantId: string, id: string) {
    if (!isUuid(id)) throw new Error("Bank account not found")
    const a = await db.bankAccount.findFirst({ where: { id, tenantId } })
    if (!a) throw new Error("Bank account not found")
    if (!a.chartOfAccountId) throw new Error("Choose the ledger account this bank account posts to first")
    return { ...a, ledgerId: a.chartOfAccountId }
}

/** Unmatched POSTED journals on the ledger account between two days, with their signed amount there */
async function ledgerCandidates(tenantId: string, ledgerId: string, from: Date, to: Date): Promise<(LedgerCandidate & { entryNumber: string })[]> {
    const rows: { id: string; entry_number: string; date: Date; reference: string | null; narration: string; amount: Prisma.Decimal }[] = await prisma.$queryRaw`
        select j.id, j.entry_number, j.date, j.reference, j.narration, sum(l.debit - l.credit) as amount
        from journal_entries j join journal_entry_lines l on l.journal_entry_id = j.id
        where j.tenant_id = ${tenantId}::uuid and j.status = 'POSTED' and l.account_id = ${ledgerId}::uuid
          and j.date >= ${from} and j.date < ${to}
          and not exists (select 1 from bank_transactions b where b.tenant_id = j.tenant_id and b.journal_entry_id = j.id and b.status in ('MATCHED', 'RECONCILED'))
        group by j.id having sum(l.debit - l.credit) <> 0
        order by j.date, j.entry_number`
    return rows.map((r) => ({ journalId: r.id, entryNumber: r.entry_number, date: ymd(r.date), reference: r.reference, narration: r.narration, amount: money(r.amount) }))
}

/** A document edited after matching gets a new journal (the old one is voided): follow it, or let the line go back to unmatched */
async function followRebuiltJournals(tenantId: string, ledgerId: string, bankAccountId: string) {
    const stale = await prisma.bankTransaction.findMany({
        where: { tenantId, bankAccountId, status: { in: [...DONE] }, journalEntry: { status: { not: "POSTED" } } },
        include: { journalEntry: { select: { sourceType: true, sourceId: true } } },
    })
    for (const t of stale) {
        const src = t.journalEntry
        const next = src?.sourceId ? await prisma.journalEntry.findFirst({ where: { tenantId, sourceType: src.sourceType, sourceId: src.sourceId, status: "POSTED" }, include: { lines: { where: { accountId: ledgerId } } } }) : null
        const same = next && money(next.lines.reduce((s, l) => s + Number(l.debit) - Number(l.credit), 0)) === signed(t)
        const taken = same && (await prisma.bankTransaction.count({ where: { tenantId, journalEntryId: next.id, status: { in: [...DONE] } } })) > 0
        // A finished statement's line only follows (so the new entry can't be matched twice); it is never unmatched behind the owner's back
        if (same && !taken) await prisma.bankTransaction.update({ where: { id: t.id }, data: { journalEntryId: next.id } })
        else if (t.status === "MATCHED") await prisma.bankTransaction.update({ where: { id: t.id }, data: { status: "UNMATCHED", journalEntryId: null, matchedType: null, matchedAt: null } })
    }
}

const info = (j: { id: string; entryNumber: string; date: Date; reference: string | null; narration: string }): MatchInfo => ({ journalId: j.id, entryNumber: j.entryNumber, date: ymd(j.date), reference: j.reference, narration: j.narration })

async function _getBankingPage(accountId?: string, statementId?: string): Promise<BankingPage> {
    const tenantId = await getTenantId(MODULE)
    const [raw, ledgerAccounts, { currencyCode }] = await Promise.all([
        prisma.bankAccount.findMany({ where: { tenantId, isActive: true }, include: { chartOfAccount: { select: { id: true, code: true, name: true } }, _count: { select: { transactions: { where: { status: "UNMATCHED" } } } } }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] }),
        prisma.account.findMany({ where: { tenantId, isActive: true, type: { in: ["ASSET", "LIABILITY", "EXPENSE"] } }, select: { id: true, code: true, name: true, type: true }, orderBy: { code: "asc" } }),
        getTenantDefaults(tenantId),
    ])
    const accounts: BankAccountRow[] = raw.map((a) => ({ id: a.id, accountName: a.accountName, bankName: a.bankName, accountNumber: a.accountNumber, ledger: a.chartOfAccount, csvMapping: (a.csvMapping as CsvMapping | null) ?? null, openLines: a._count.transactions }))
    const account = accounts.find((a) => a.id === accountId) ?? accounts[0] ?? null
    const empty = { accounts, ledgerAccounts, account, statements: [], statement: null, lines: [], candidates: [], currency: currencyCode }
    if (!account) return empty

    const stmts = await prisma.bankStatement.findMany({ where: { tenantId, bankAccountId: account.id }, include: { transactions: { select: { status: true } } }, orderBy: { startDate: "desc" } })
    const statements: StatementRow[] = stmts.map((s) => ({ id: s.id, number: s.statementNumber, start: ymd(s.startDate), end: ymd(s.endDate), opening: money(s.openingBalance), closing: money(s.closingBalance), status: s.status, lines: s.transactions.length, open: s.transactions.filter((t) => t.status === "UNMATCHED").length }))
    const current = statements.find((s) => s.id === statementId) ?? statements.find((s) => s.status !== "RECONCILED") ?? statements[0]
    if (!current || !account.ledger) return { ...empty, statements }
    const ledgerId = account.ledger.id
    await followRebuiltJournals(tenantId, ledgerId, account.id)

    const start = new Date(`${current.start}T00:00:00Z`)
    const end = new Date(`${current.end}T00:00:00Z`)
    // shortcut: suggestions and the pick list look 30 days either side of the statement; widen if banks post later than that
    const [txns, candidates, ledgerRow, unclearedRow] = await Promise.all([
        prisma.bankTransaction.findMany({ where: { tenantId, statementId: current.id }, include: { journalEntry: { select: { id: true, entryNumber: true, date: true, reference: true, narration: true } } }, orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }] }),
        ledgerCandidates(tenantId, ledgerId, new Date(start.getTime() - 30 * 86_400_000), new Date(end.getTime() + 31 * 86_400_000)),
        prisma.$queryRaw<{ total: Prisma.Decimal | null }[]>`select sum(l.debit - l.credit) as total from journal_entry_lines l join journal_entries j on j.id = l.journal_entry_id where j.tenant_id = ${tenantId}::uuid and j.status = 'POSTED' and l.account_id = ${ledgerId}::uuid and j.date < ${dayAfter(end)}`,
        prisma.$queryRaw<{ total: Prisma.Decimal | null; n: bigint }[]>`
            select sum(x.amount) as total, count(*) as n from (
              select sum(l.debit - l.credit) as amount from journal_entry_lines l join journal_entries j on j.id = l.journal_entry_id
              where j.tenant_id = ${tenantId}::uuid and j.status = 'POSTED' and l.account_id = ${ledgerId}::uuid and j.date < ${dayAfter(end)}
                and not exists (select 1 from bank_transactions b where b.tenant_id = j.tenant_id and b.journal_entry_id = j.id and b.status in ('MATCHED', 'RECONCILED'))
              group by j.id having sum(l.debit - l.credit) <> 0) x`,
    ])
    const lines: LineRow[] = txns.map((t) => {
        const amount = signed(t)
        const base = { id: t.id, date: ymd(t.transactionDate), description: t.description, reference: t.reference, amount, status: t.status }
        return { ...base, match: t.journalEntry ? info(t.journalEntry) : null, suggestions: t.status === "UNMATCHED" ? suggestMatches(base, candidates).slice(0, 3).map(({ journalId, entryNumber, date, reference, narration }) => ({ journalId, entryNumber, date, reference, narration })) : [] }
    })
    const linesTotal = money(lines.reduce((s, l) => s + l.amount, 0))
    return {
        ...empty,
        statements,
        statement: { ...current, linesTotal, difference: money(current.closing - current.opening - linesTotal), ledgerBalance: money(ledgerRow[0]?.total ?? 0), uncleared: money(unclearedRow[0]?.total ?? 0), unclearedCount: Number(unclearedRow[0]?.n ?? 0) },
        lines,
        candidates: candidates.map(({ journalId, entryNumber, date, reference, narration, amount }) => ({ journalId, entryNumber, date, reference, narration, amount })),
    }
}

export interface BankAccountInput { accountName: string; bankName: string; accountNumber: string; ledgerAccountId: string }

async function _saveBankAccount(id: string | null, input: BankAccountInput): Promise<{ id: string }> {
    const tenantId = await getTenantManagerId(MODULE)
    const accountName = String(input.accountName ?? "").trim().slice(0, 120)
    const bankName = String(input.bankName ?? "").trim().slice(0, 120)
    const accountNumber = String(input.accountNumber ?? "").replace(/\s+/g, "").slice(0, 40)
    if (!accountName || !bankName || !accountNumber) throw new Error("Enter the account name, bank and account number")
    if (!isUuid(input.ledgerAccountId) || !(await prisma.account.findFirst({ where: { id: input.ledgerAccountId, tenantId, type: { in: ["ASSET", "LIABILITY"] } } }))) throw new Error("Choose an asset or liability ledger account (a bank, cash or card account)")
    const clash = await prisma.bankAccount.findFirst({ where: { tenantId, accountNumber, ...(id ? { id: { not: id } } : {}) } })
    if (clash) throw new Error("Another bank account already has this account number")
    const data = { accountName, bankName, accountNumber, chartOfAccountId: input.ledgerAccountId }
    if (id) {
        if (!isUuid(id)) throw new Error("Bank account not found")
        const before = await prisma.bankAccount.findFirst({ where: { id, tenantId }, select: { chartOfAccountId: true } })
        if (before && before.chartOfAccountId !== input.ledgerAccountId && (await prisma.bankTransaction.count({ where: { tenantId, bankAccountId: id, status: { in: [...DONE] } } })))
            throw new Error("Lines of this account are matched to entries on its ledger account: unmatch them (reopen finished statements) before changing it")
        if ((await prisma.bankAccount.updateMany({ where: { id, tenantId }, data })).count !== 1) throw new Error("Bank account not found")
        revalidatePath(PATH)
        return { id }
    }
    // shortcut: statements are in the business's currency (ledger amounts are); a foreign-currency bank account needs conversion first
    const created = await prisma.bankAccount.create({ data: { ...data, tenantId, currencyCode: (await getTenantDefaults(tenantId)).currencyCode } })
    revalidatePath(PATH)
    return { id: created.id }
}

function cleanMapping(m: CsvMapping, headers: string[]): CsvMapping {
    const col = (v: unknown, required: boolean, what: string) => {
        const s = typeof v === "string" ? v.trim() : ""
        if (!s) { if (required) throw new Error(`Choose the column with the ${what}`); return undefined }
        if (!headers.includes(s)) throw new Error(`The file has no column "${s}"`)
        return s
    }
    if (!["DMY", "MDY", "YMD"].includes(m?.dateOrder)) throw new Error("Choose how dates are written")
    const amount = col(m.amount, false, "amount")
    const debit = amount ? undefined : col(m.debit, true, "money going out")
    const credit = amount ? undefined : col(m.credit, true, "money coming in")
    return { date: col(m.date, true, "date")!, description: col(m.description, true, "description")!, reference: col(m.reference, false, "reference"), amount, debit, credit, balance: col(m.balance, false, "balance"), dateOrder: m.dateOrder }
}

async function _importStatement(accountId: string, csv: string, mapping: CsvMapping): Promise<{ statementId: string; added: number; skipped: number }> {
    const tenantId = await getTenantWriterId(MODULE)
    if (typeof csv !== "string" || csv.length > MAX_CSV) throw new Error("The file must be a CSV under 1 MB")
    const account = await ownAccount(prisma, tenantId, accountId)
    const m = cleanMapping(mapping, csvHeaders(csv))
    const { lines, problems } = parseStatement(csv, m)
    if (problems.length) throw new Error(`Nothing imported. ${problems.slice(0, 5).join("; ")}${problems.length > 5 ? ` and ${problems.length - 5} more` : ""}`)
    if (!lines.length) throw new Error("The file has no statement lines")
    const known = new Set((await prisma.bankTransaction.findMany({ where: { tenantId, bankAccountId: account.id, importKey: { in: lines.map((l) => l.importKey) } }, select: { importKey: true } })).map((t) => t.importKey))
    const fresh = lines.filter((l) => !known.has(l.importKey))
    if (!fresh.length) throw new Error(`All ${lines.length} lines were imported before`)

    // Banks list newest first or oldest first: the running balance tells (dates can't when a file is one day), else the dates
    const withBalance = lines.every((l) => l.balance !== null)
    const newestFirst = withBalance && lines.length > 1
        ? money(lines[0].balance! + lines[1].amount) !== lines[1].balance
        : lines[0].date > lines[lines.length - 1].date
    const ordered = (newestFirst ? [...lines].reverse() : lines).filter((l) => !known.has(l.importKey))
    const prev = await prisma.bankStatement.findFirst({ where: { tenantId, bankAccountId: account.id }, orderBy: { endDate: "desc" } })
    const sum = money(fresh.reduce((s, l) => s + l.amount, 0))
    const first = ordered[0]
    const last = ordered[ordered.length - 1]
    // From the new lines only, so a file overlapping an earlier import still adds up
    const opening = withBalance ? money(first.balance! - first.amount) : money(prev?.closingBalance ?? account.openingBalance)
    const closing = withBalance ? money(last.balance) : money(opening + sum)
    const dates = fresh.map((l) => l.date).sort()

    const statementId = await prisma.$transaction(async (tx) => {
        const s = await tx.bankStatement.create({
            data: { tenantId, bankAccountId: account.id, statementNumber: await nextSequence(tx, "bankStatement", tenantId, "STMT-", 4), startDate: new Date(`${dates[0]}T00:00:00Z`), endDate: new Date(`${dates[dates.length - 1]}T00:00:00Z`), openingBalance: opening, closingBalance: closing, status: "IN_PROGRESS" },
        })
        await tx.bankTransaction.createMany({
            data: fresh.map((l) => ({ tenantId, bankAccountId: account.id, statementId: s.id, transactionDate: new Date(`${l.date}T00:00:00Z`), type: l.amount > 0 ? "DEPOSIT" as const : "WITHDRAWAL" as const, amount: Math.abs(l.amount), balance: l.balance, description: l.description || "(no description)", reference: l.reference, importKey: l.importKey })),
            skipDuplicates: true,
        })
        await tx.bankAccount.update({ where: { id: account.id }, data: { csvMapping: m as unknown as Prisma.InputJsonValue } })
        return s.id
    })
    revalidatePath(PATH)
    return { statementId, added: fresh.length, skipped: lines.length - fresh.length }
}

/** The line, locked, on a statement that isn't finished */
async function openLine(tx: Prisma.TransactionClient, tenantId: string, lineId: string) {
    if (!isUuid(lineId)) throw new Error("Statement line not found")
    await tx.$queryRaw`select id from bank_transactions where id = ${lineId}::uuid and tenant_id = ${tenantId}::uuid for update`
    const line = await tx.bankTransaction.findFirst({ where: { id: lineId, tenantId }, include: { statement: { select: { status: true } }, bankAccount: { select: { chartOfAccountId: true } } } })
    if (!line) throw new Error("Statement line not found")
    if (line.statement?.status === "RECONCILED") throw new Error("This statement is finished: reopen it first")
    return line
}

async function matchIn(tx: Prisma.TransactionClient, tenantId: string, lineId: string, journalId: string, how: "MANUAL" | "CREATED") {
    const line = await openLine(tx, tenantId, lineId)
    if (line.status !== "UNMATCHED") throw new Error("This line is already matched or excluded")
    if (!isUuid(journalId)) throw new Error("Ledger entry not found")
    await tx.$queryRaw`select id from journal_entries where id = ${journalId}::uuid and tenant_id = ${tenantId}::uuid for update`
    const j = await tx.journalEntry.findFirst({ where: { id: journalId, tenantId, status: "POSTED" }, include: { lines: { where: { accountId: line.bankAccount.chartOfAccountId ?? "" } } } })
    if (!j || !j.lines.length) throw new Error("That ledger entry doesn't touch this bank account")
    if (money(j.lines.reduce((s, l) => s + Number(l.debit) - Number(l.credit), 0)) !== signed(line)) throw new Error("The amounts differ: match a line to an entry of the same amount")
    if (await tx.bankTransaction.count({ where: { tenantId, journalEntryId: j.id, status: { in: [...DONE] } } })) throw new Error("That ledger entry is already matched to another line")
    await tx.bankTransaction.update({ where: { id: line.id }, data: { status: "MATCHED", journalEntryId: j.id, matchedType: "JOURNAL_ENTRY", matchedAt: new Date(), matchConfidence: how } })
}

async function _matchLine(lineId: string, journalId: string) {
    const tenantId = await getTenantWriterId(MODULE)
    await prisma.$transaction((tx) => matchIn(tx, tenantId, lineId, journalId, "MANUAL"))
    revalidatePath(PATH)
    return { status: "MATCHED" }
}

async function _unmatchLine(lineId: string) {
    const tenantId = await getTenantWriterId(MODULE)
    await prisma.$transaction(async (tx) => {
        await openLine(tx, tenantId, lineId)
        await tx.bankTransaction.update({ where: { id: lineId }, data: { status: "UNMATCHED", journalEntryId: null, matchedType: null, matchedAt: null, matchConfidence: null } })
    })
    revalidatePath(PATH)
    return { status: "UNMATCHED" }
}

/** Lines that need no ledger entry (a reversal the bank made and undid the same day, a line already counted elsewhere) */
async function _excludeLine(lineId: string, exclude: boolean) {
    const tenantId = await getTenantWriterId(MODULE)
    await prisma.$transaction(async (tx) => {
        const line = await openLine(tx, tenantId, lineId)
        if (exclude && line.status !== "UNMATCHED") throw new Error("Unmatch the line first")
        if (!exclude && line.status !== "EXCLUDED") throw new Error("This line isn't excluded")
        await tx.bankTransaction.update({ where: { id: lineId }, data: { status: exclude ? "EXCLUDED" : "UNMATCHED" } })
    })
    revalidatePath(PATH)
    return { status: exclude ? "EXCLUDED" : "UNMATCHED" }
}

/** Money out with no entry yet (bank charges, a card payment): record it as a paid expense from this bank and match it */
async function _expenseFromLine(lineId: string, expenseAccountId: string, title: string) {
    const tenantId = await getTenantWriterId(MODULE)
    const line = await prisma.$transaction((tx) => openLine(tx, tenantId, lineId))
    if (line.status !== "UNMATCHED") throw new Error("This line is already matched or excluded")
    if (signed(line) >= 0) throw new Error("Only money going out can be an expense; record money coming in as a transfer or a payment")
    const account = isUuid(expenseAccountId) ? await prisma.account.findFirst({ where: { id: expenseAccountId, tenantId, type: "EXPENSE" } }) : null
    if (!account) throw new Error("Choose an expense account")
    // shortcut: the line is locked only while checked, so two quick clicks could make two expenses (the second isn't matched); the screen disables the button while saving
    const r = await createExpense({
        title: String(title ?? "").trim().slice(0, 120) || line.description.slice(0, 120),
        category: account.name, accountId: account.id, paymentAccountId: line.bankAccount.chartOfAccountId ?? undefined,
        amount: -signed(line), expenseDate: ymd(line.transactionDate), paymentMethod: "BANK_TRANSFER",
        paymentReference: line.reference ?? undefined, status: "PAID", notes: `From bank statement line: ${line.description}`.slice(0, 500),
    })
    if (r.error) throw new Error(r.error)
    if (!r.journalEntryId) return { status: "WAITING" as const } // the business's approval rule holds it; match it once approved
    await prisma.$transaction((tx) => matchIn(tx, tenantId, lineId, r.journalEntryId!, "CREATED"))
    revalidatePath(PATH)
    return { status: "MATCHED" as const }
}

/** Money moved between this bank and another bank, cash, card or loan account: a journal between the two, matched */
async function _transferFromLine(lineId: string, otherAccountId: string) {
    const tenantId = await getTenantManagerId(MODULE)
    await prisma.$transaction(async (tx) => {
        const line = await openLine(tx, tenantId, lineId)
        if (line.status !== "UNMATCHED") throw new Error("This line is already matched or excluded")
        const bankLedger = line.bankAccount.chartOfAccountId
        if (!bankLedger) throw new Error("Choose the ledger account this bank account posts to first")
        const other = isUuid(otherAccountId) ? await tx.account.findFirst({ where: { id: otherAccountId, tenantId, type: { in: ["ASSET", "LIABILITY"] } } }) : null
        if (!other || other.id === bankLedger) throw new Error("Choose the other bank, cash, card or loan account")
        await assertOpenPeriodIn(tx, tenantId, line.transactionDate)
        const amount = signed(line)
        const abs = Math.abs(amount)
        const date = line.transactionDate
        const je = await tx.journalEntry.create({
            data: {
                tenantId, entryNumber: await nextSequence(tx, "journalEntry", tenantId, `JE-${date.getUTCFullYear()}-`, 4), date, reference: line.reference, sourceType: "MANUAL",
                narration: `Transfer: ${line.description}`.slice(0, 500), status: "POSTED", totalDebit: abs, totalCredit: abs, currencyCode: (await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { currencyCode: true } })).currencyCode,
                lines: { create: [
                    { tenantId, accountId: bankLedger, debit: amount > 0 ? abs : 0, credit: amount < 0 ? abs : 0, description: line.description.slice(0, 200) },
                    { tenantId, accountId: other.id, debit: amount < 0 ? abs : 0, credit: amount > 0 ? abs : 0, description: line.description.slice(0, 200) },
                ] },
            },
        })
        // accounts.balance is a cache in each account's normal direction (reports read journal lines)
        const bank = await tx.account.findUniqueOrThrow({ where: { id: bankLedger } })
        await tx.account.update({ where: { id: bank.id }, data: { balance: { increment: bank.type === "ASSET" ? amount : -amount } } })
        await tx.account.update({ where: { id: other.id }, data: { balance: { increment: other.type === "ASSET" ? -amount : amount } } })
        await matchIn(tx, tenantId, lineId, je.id, "CREATED")
    })
    revalidatePath(PATH)
    return { status: "MATCHED" }
}

async function _finishStatement(statementId: string) {
    const tenantId = await getTenantManagerId(MODULE)
    if (!isUuid(statementId)) throw new Error("Statement not found")
    const st = await prisma.bankStatement.findFirst({ where: { id: statementId, tenantId }, select: { bankAccount: { select: { id: true, chartOfAccountId: true } } } })
    if (st?.bankAccount.chartOfAccountId) await followRebuiltJournals(tenantId, st.bankAccount.chartOfAccountId, st.bankAccount.id)
    const number = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`select id from bank_statements where id = ${statementId}::uuid and tenant_id = ${tenantId}::uuid for update`
        const s = await tx.bankStatement.findFirst({ where: { id: statementId, tenantId }, include: { transactions: { select: { status: true, amount: true, type: true } } } })
        if (!s) throw new Error("Statement not found")
        if (s.status === "RECONCILED") throw new Error("This statement is already finished")
        const open = s.transactions.filter((t) => t.status === "UNMATCHED").length
        if (open) throw new Error(`${open} line${open === 1 ? " is" : "s are"} still unmatched: match or exclude ${open === 1 ? "it" : "them"} first`)
        const stale = await tx.bankTransaction.count({ where: { tenantId, statementId, status: "MATCHED", journalEntry: { status: { not: "POSTED" } } } })
        if (stale) throw new Error("An entry a line is matched to was changed since: reload the page and check the matches")
        const diff = money(Number(s.closingBalance) - Number(s.openingBalance) - s.transactions.reduce((t, x) => t + signed(x), 0))
        if (diff !== 0) throw new Error(`The lines don't add up to the closing balance (difference ${diff}): a line may be missing from the file`)
        await tx.bankTransaction.updateMany({ where: { tenantId, statementId, status: "MATCHED" }, data: { status: "RECONCILED", reconciledAt: new Date() } })
        await tx.bankStatement.update({ where: { id: statementId }, data: { status: "RECONCILED", reconciledAt: new Date(), reconciledBalance: s.closingBalance } })
        return s.statementNumber
    })
    await logTenantAudit(tenantId, "BANK_STATEMENT_RECONCILED", { target: { type: "bank_statement", id: statementId }, metadata: { number } })
    revalidatePath(PATH)
    return { status: "RECONCILED" }
}

async function _reopenStatement(statementId: string, reason: string) {
    const tenantId = await getTenantManagerId(MODULE)
    const why = String(reason ?? "").trim().slice(0, 300)
    if (!why) throw new Error("Say why the statement is reopened")
    if (!isUuid(statementId)) throw new Error("Statement not found")
    const s = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`select id from bank_statements where id = ${statementId}::uuid and tenant_id = ${tenantId}::uuid for update`
        const s = await tx.bankStatement.findFirst({ where: { id: statementId, tenantId, status: "RECONCILED" } })
        if (!s) throw new Error("Only a finished statement can be reopened")
        await tx.bankTransaction.updateMany({ where: { tenantId, statementId, status: "RECONCILED" }, data: { status: "MATCHED", reconciledAt: null } })
        await tx.bankStatement.update({ where: { id: statementId }, data: { status: "IN_PROGRESS", reconciledAt: null } })
        return s
    })
    await logTenantAudit(tenantId, "BANK_STATEMENT_REOPENED", { target: { type: "bank_statement", id: statementId }, metadata: { number: s.statementNumber, reason: why } })
    revalidatePath(PATH)
    return { status: "IN_PROGRESS" }
}

/** A statement imported with the wrong columns: delete it with its lines (the ledger entries stay) */
async function _deleteStatement(statementId: string) {
    const tenantId = await getTenantManagerId(MODULE)
    if (!isUuid(statementId)) throw new Error("Statement not found")
    const s = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`select id from bank_statements where id = ${statementId}::uuid and tenant_id = ${tenantId}::uuid for update`
        const s = await tx.bankStatement.findFirst({ where: { id: statementId, tenantId } })
        if (!s) throw new Error("Statement not found")
        if (s.status === "RECONCILED") throw new Error("Reopen the statement before deleting it")
        await tx.bankTransaction.deleteMany({ where: { tenantId, statementId } })
        await tx.bankStatement.delete({ where: { id: statementId } })
        return s
    })
    await logTenantAudit(tenantId, "BANK_STATEMENT_DELETED", { target: { type: "bank_statement", id: statementId }, metadata: { number: s.statementNumber } })
    revalidatePath(PATH)
    return { deleted: true }
}

export async function getBankingPage(accountId?: string, statementId?: string) { return safeAction(() => _getBankingPage(accountId, statementId)) }
export async function saveBankAccount(id: string | null, input: BankAccountInput) { return safeAction(() => _saveBankAccount(id, input)) }
export async function importStatement(accountId: string, csv: string, mapping: CsvMapping) { return safeAction(() => _importStatement(accountId, csv, mapping)) }
export async function matchLine(lineId: string, journalId: string) { return safeAction(() => _matchLine(lineId, journalId)) }
export async function unmatchLine(lineId: string) { return safeAction(() => _unmatchLine(lineId)) }
export async function excludeLine(lineId: string, exclude: boolean) { return safeAction(() => _excludeLine(lineId, exclude)) }
export async function expenseFromLine(lineId: string, expenseAccountId: string, title: string) { return safeAction(() => _expenseFromLine(lineId, expenseAccountId, title)) }
export async function transferFromLine(lineId: string, otherAccountId: string) { return safeAction(() => _transferFromLine(lineId, otherAccountId)) }
export async function finishStatement(statementId: string) { return safeAction(() => _finishStatement(statementId)) }
export async function reopenStatement(statementId: string, reason: string) { return safeAction(() => _reopenStatement(statementId, reason)) }
export async function deleteStatement(statementId: string) { return safeAction(() => _deleteStatement(statementId)) }
