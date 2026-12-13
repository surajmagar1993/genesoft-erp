import { prisma } from "@/lib/prisma"
import { ledgerRoleOf, type LedgerRole } from "@/lib/ledger"
import { getTenantTaxContext } from "@/lib/tenant-tax"
import { COUNTRIES } from "@/lib/constants/countries"
import { cents, ledgerNames, tallyGroupFor, voucherTypeFor, type TallyBillType, type TallyEntry, type TallyLedger, type TallyVoucher, type TallyVoucherType } from "@/lib/tally-xml"

/**
 * The general ledger of a date range as Tally masters and vouchers (PHASE7_PLAN.md).
 * One POSTED journal = one voucher, in the business's own currency; lines on Accounts
 * Receivable / Payable go to the customer's or supplier's ledger, bill-wise by document number.
 * Server-only.
 */

// shortcut: one request builds the whole period in memory; past this, ask for a shorter period (or stream)
export const TALLY_MAX_ENTRIES = 20000

export interface TallyExportSummary {
    from: string
    to: string
    ledgers: number
    parties: number
    vouchers: { type: TallyVoucherType; count: number }[]
    totalDebit: number
    totalCredit: number
    /** Debit minus credit of all opening balances: 0 when the books balance */
    openingDifference: number
    /** The business's currency, which the amounts are in */
    currency: string
}

export interface TallyExport {
    ledgers: TallyLedger[]
    vouchers: TallyVoucher[]
    /** Ledgers in this export sent to Tally for the first time (saved on download by saveIssuedTallyNames) */
    newNames: { sourceId: string; name: string }[]
    summary: TallyExportSummary
}

type Ref = { type: TallyBillType; name?: string }
type JournalSource = { sourceType: string; sourceId: string | null; reference: string | null }

const ymd = (d: Date) => d.toISOString().slice(0, 10)
const n = (v: unknown) => Number(v) || 0

/** Document numbers behind payments, credit notes, vendor credits and their refunds */
async function refLookup(tenantId: string, journals: JournalSource[]): Promise<(j: JournalSource) => Ref> {
    const ids = (prefix: string) => journals.filter((j) => j.sourceId?.startsWith(prefix)).map((j) => j.sourceId!.slice(prefix.length))
    const paymentIds = journals.filter((j) => j.sourceType === "PAYMENT" && j.sourceId && !j.sourceId.includes(":")).map((j) => j.sourceId!)
    const [payments, creditNotes, cnRefunds, vendorCredits, vcRefunds] = await Promise.all([
        prisma.payment.findMany({ where: { tenantId, id: { in: paymentIds } }, select: { id: true, invoice: { select: { invoiceNumber: true } }, bill: { select: { billNumber: true } } } }),
        prisma.creditNote.findMany({ where: { tenantId, id: { in: ids("credit-note:") } }, select: { id: true, invoice: { select: { invoiceNumber: true } } } }),
        prisma.creditNoteRefund.findMany({ where: { tenantId, id: { in: ids("credit-note-refund:") } }, select: { id: true, creditNote: { select: { creditNoteNumber: true, invoice: { select: { invoiceNumber: true } } } } } }),
        prisma.vendorCredit.findMany({ where: { tenantId, id: { in: ids("vendor-credit:") } }, select: { id: true, bill: { select: { billNumber: true } } } }),
        prisma.vendorCreditRefund.findMany({ where: { tenantId, id: { in: ids("vendor-credit-refund:") } }, select: { id: true, vendorCredit: { select: { creditNumber: true, bill: { select: { billNumber: true } } } } } }),
    ])
    const pay = new Map(payments.map((p) => [p.id, p.invoice?.invoiceNumber ?? p.bill?.billNumber ?? null]))
    const cn = new Map(creditNotes.map((c) => [c.id, c.invoice?.invoiceNumber ?? null]))
    const cnr = new Map(cnRefunds.map((r) => [r.id, r.creditNote.invoice?.invoiceNumber ?? r.creditNote.creditNoteNumber]))
    const vc = new Map(vendorCredits.map((c) => [c.id, c.bill?.billNumber ?? null]))
    const vcr = new Map(vcRefunds.map((r) => [r.id, r.vendorCredit.bill?.billNumber ?? r.vendorCredit.creditNumber]))
    const agst = (name: string | null | undefined): Ref => (name ? { type: "Agst Ref", name } : { type: "On Account" })
    const own = (j: JournalSource): Ref => (j.reference ? { type: "New Ref", name: j.reference } : { type: "On Account" })

    return (j) => {
        const id = j.sourceId ?? ""
        const after = (p: string) => id.slice(p.length)
        // Refunds first: their prefixes start like the credit's own
        if (id.startsWith("credit-note-refund:")) return agst(cnr.get(after("credit-note-refund:")))
        if (id.startsWith("vendor-credit-refund:")) return agst(vcr.get(after("vendor-credit-refund:")))
        if (id.startsWith("credit-note:")) { const inv = cn.get(after("credit-note:")); return inv ? agst(inv) : own(j) }
        if (id.startsWith("vendor-credit:")) { const bill = vc.get(after("vendor-credit:")); return bill ? agst(bill) : own(j) }
        // A deposit's receipt has no customer line (deposits held is its own ledger)
        if (id.startsWith("rental-deposit:")) return own(j)
        if (j.sourceType === "INVOICE" || j.sourceType === "BILL") return own(j)
        if (j.sourceType === "PAYMENT") return agst(pay.get(id))
        return { type: "On Account" }
    }
}

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && ymd(new Date(`${v}T00:00:00Z`)) === v

export async function buildTallyExport(tenantId: string, from: string, to: string): Promise<TallyExport> {
    if (!isDay(from) || !isDay(to)) throw new Error("Choose a start and end date")
    if (from > to) throw new Error("The start date is after the end date")
    const start = new Date(`${from}T00:00:00Z`)
    const end = new Date(`${to}T23:59:59.999Z`)

    const [accounts, banks, contacts, tax, issuedRows] = await Promise.all([
        prisma.account.findMany({ where: { tenantId }, select: { id: true, code: true, name: true, type: true, isGroup: true }, orderBy: { code: "asc" } }),
        prisma.bankAccount.findMany({ where: { tenantId, chartOfAccountId: { not: null } }, select: { chartOfAccountId: true } }),
        prisma.contact.findMany({ where: { tenantId }, select: { id: true, displayName: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
        getTenantTaxContext(tenantId),
        prisma.tallyLedgerName.findMany({ where: { tenantId }, select: { sourceId: true, name: true }, orderBy: { createdAt: "asc" } }),
    ])
    const india = tax.regime.mode === "IN_GST"
    if (!india) throw new Error("Export to Tally is available for businesses in India only.")

    const accountById = new Map(accounts.map((a) => [a.id, a]))
    // A bank account's ledger: an asset is a bank, a liability (credit card, overdraft) an overdraft in Tally
    const role = new Map<string, LedgerRole | "BANK_OD" | null>(accounts.map((a) => [a.id, ledgerRoleOf(a)]))
    for (const b of banks) {
        const a = b.chartOfAccountId ? accountById.get(b.chartOfAccountId) : undefined
        if (a && !role.get(a.id)) role.set(a.id, a.type === "LIABILITY" ? "BANK_OD" : "BANK")
    }
    const partyAccounts = accounts.filter((a) => role.get(a.id) === "AR" || role.get(a.id) === "AP").map((a) => a.id)
    const isParty = (accountId: string, contactId: string | null) => !!contactId && partyAccounts.includes(accountId)
    const issued = new Map(issuedRows.map((r) => [r.sourceId, r.name]))
    const names = ledgerNames(accounts, contacts.map((c) => ({ id: c.id, name: c.displayName })), issued)
    const exported: string[] = []

    /* Opening balances: everything before the first day */
    const accountRows: { account_id: string; amount: number }[] = await prisma.$queryRaw`
        select l.account_id::text as account_id, coalesce(sum(l.debit - l.credit), 0)::float8 as amount
        from journal_entry_lines l join journal_entries j on j.id = l.journal_entry_id
        where l.tenant_id = ${tenantId}::uuid and j.status = 'POSTED' and j.date < ${start}
          and not (l.contact_id is not null and l.account_id = any(${partyAccounts}::uuid[]))
        group by l.account_id`
    const partyRows: { contact_id: string; account_id: string; amount: number; date: Date; source_type: string; source_id: string | null; reference: string | null }[] = await prisma.$queryRaw`
        select l.contact_id::text as contact_id, l.account_id::text as account_id, (l.debit - l.credit)::float8 as amount, j.date, j.source_type::text as source_type, j.source_id, j.reference
        from journal_entry_lines l join journal_entries j on j.id = l.journal_entry_id
        where l.tenant_id = ${tenantId}::uuid and j.status = 'POSTED' and j.date < ${start}
          and l.contact_id is not null and l.account_id = any(${partyAccounts}::uuid[])`

    const journals = await prisma.journalEntry.findMany({
        where: { tenantId, status: "POSTED", date: { gte: start, lte: end } },
        select: { id: true, entryNumber: true, date: true, reference: true, sourceType: true, sourceId: true, narration: true, lines: { select: { accountId: true, contactId: true, debit: true, credit: true } } },
        orderBy: [{ date: "asc" }, { entryNumber: "asc" }],
        take: TALLY_MAX_ENTRIES + 1,
    })
    if (journals.length > TALLY_MAX_ENTRIES) throw new Error(`More than ${TALLY_MAX_ENTRIES.toLocaleString("en-GB")} entries in this period. Export a shorter period.`)

    const refOf = await refLookup(tenantId, [
        ...journals.map((j) => ({ sourceType: j.sourceType, sourceId: j.sourceId, reference: j.reference })),
        ...partyRows.map((r) => ({ sourceType: r.source_type, sourceId: r.source_id, reference: r.reference })),
    ])

    /* Opening balances per ledger */
    const accountOpening = new Map<string, number>()
    const retained = accounts.find((a) => role.get(a.id) === "RETAINED_EARNINGS")
    // Tally has no opening balance on income or expense ledgers: profit before the period goes to retained earnings
    let earlierProfit = 0
    for (const r of accountRows) {
        const a = accountById.get(r.account_id)
        if (!a) continue
        if (a.type === "REVENUE" || a.type === "EXPENSE") earlierProfit += r.amount
        else accountOpening.set(a.id, (accountOpening.get(a.id) ?? 0) + r.amount)
    }
    const retainedKey = retained?.id ?? "retained-earnings"
    if (cents(earlierProfit) !== 0) accountOpening.set(retainedKey, (accountOpening.get(retainedKey) ?? 0) + earlierProfit)

    const partyOpening = new Map<string, { account: string; bills: Map<string, { amount: number; date: string }> }>()
    for (const r of partyRows) {
        const p = partyOpening.get(r.contact_id) ?? { account: r.account_id, bills: new Map() }
        const ref = refOf({ sourceType: r.source_type, sourceId: r.source_id, reference: r.reference })
        const name = ref.name ?? "Opening balance"
        const b = p.bills.get(name) ?? { amount: 0, date: ymd(r.date) }
        b.amount += r.amount
        if (ymd(r.date) < b.date) b.date = ymd(r.date)
        p.bills.set(name, b)
        partyOpening.set(r.contact_id, p)
    }

    /* Vouchers */
    const usedAccounts = new Set<string>()
    const usedParties = new Map<string, string>() // contact → AR/AP account
    let totalDebit = 0
    let totalCredit = 0
    const counts = new Map<TallyVoucherType, number>()
    const vouchers: TallyVoucher[] = journals.map((j) => {
        const ref = refOf(j)
        const entries: TallyEntry[] = j.lines.map((l) => {
            const amount = cents(n(l.debit) - n(l.credit))
            totalDebit += n(l.debit)
            totalCredit += n(l.credit)
            if (isParty(l.accountId, l.contactId)) {
                if (!usedParties.has(l.contactId!)) usedParties.set(l.contactId!, l.accountId)
                return { ledger: names.get(l.contactId!)!, amount, party: true, bill: ref }
            }
            usedAccounts.add(l.accountId)
            const r = role.get(l.accountId)
            return { ledger: names.get(l.accountId)!, amount, cashOrBank: r === "CASH" || r === "BANK" || r === "BANK_OD" }
        }).filter((e) => e.amount !== 0)
        const type = voucherTypeFor(j.sourceType, j.sourceId, entries)
        counts.set(type, (counts.get(type) ?? 0) + 1)
        return {
            remoteId: `genesoft-${j.sourceType}-${j.sourceId ?? j.id}`,
            type,
            date: ymd(j.date),
            // A payment's reference is the invoice or bill it pays: part payments need their own numbers
            number: j.sourceType === "PAYMENT" ? j.entryNumber : j.reference || j.entryNumber,
            reference: j.reference || undefined,
            narration: j.narration,
            entries,
        }
    })

    /* Masters: every ledger with an opening balance or used in the period */
    const ledgers: TallyLedger[] = []
    for (const a of accounts) {
        const opening = cents(accountOpening.get(a.id) ?? 0)
        if (opening === 0 && !usedAccounts.has(a.id)) continue
        exported.push(a.id)
        const r = role.get(a.id) ?? null
        ledgers.push({
            name: names.get(a.id)!,
            parent: tallyGroupFor(a.type, r),
            opening,
            dutyHead: india ? ({ CGST: "Central Tax", SGST: "State Tax", IGST: "Integrated Tax" } as const)[r as "CGST"] : undefined,
        })
    }
    if (!retained && cents(accountOpening.get(retainedKey) ?? 0) !== 0) {
        const taken = new Set(ledgers.map((l) => l.name.toLowerCase()))
        let name = "Retained Earnings"
        for (let i = 2; taken.has(name.toLowerCase()); i++) name = `Retained Earnings (${i})`
        ledgers.push({ name, parent: "Reserves & Surplus", opening: cents(accountOpening.get(retainedKey)!) })
    }

    // Open bills, each rounded; the opening is their sum so Tally's bill-wise check adds up
    const openBills = new Map([...partyOpening].map(([id, p]) => [id, [...p.bills]
        .map(([name, b]) => ({ name, date: b.date, amount: cents(b.amount) }))
        .filter((b) => b.amount !== 0)]))
    const partyIds = [...new Set([...usedParties.keys(), ...[...openBills].filter(([, bills]) => bills.length > 0).map(([id]) => id)])]
    const details = await prisma.contact.findMany({
        where: { tenantId, id: { in: partyIds } },
        select: { id: true, gstin: true, billingAddress: true, countryCode: true },
    })
    const detailById = new Map(details.map((d) => [d.id, d]))
    for (const id of partyIds) {
        exported.push(id)
        const opening = partyOpening.get(id)
        const account = usedParties.get(id) ?? opening!.account
        const d = detailById.get(id)
        const addr = (d?.billingAddress ?? {}) as Record<string, unknown>
        const s = (k: string) => (typeof addr[k] === "string" ? (addr[k] as string).trim() : "")
        const countryRaw = d?.countryCode || s("country")
        const country = COUNTRIES.find((c) => c.code === countryRaw.toUpperCase() || c.name.toLowerCase() === countryRaw.toLowerCase())?.name
        const gstin = india ? d?.gstin?.trim() || undefined : undefined
        ledgers.push({
            name: names.get(id)!,
            parent: tallyGroupFor("", role.get(account) ?? "AR"),
            opening: cents((openBills.get(id) ?? []).reduce((t, b) => t + b.amount, 0)),
            billWise: true,
            bills: openBills.get(id) ?? [],
            address: [s("street"), s("city")].filter(Boolean),
            state: s("state") || undefined,
            country,
            pincode: s("zip") || undefined,
            gstin,
            gstRegistration: india ? (gstin ? "Regular" : "Unregistered") : undefined,
        })
    }

    return {
        ledgers,
        vouchers,
        newNames: exported.filter((id) => !issued.has(id)).map((id) => ({ sourceId: id, name: names.get(id)! })),
        summary: {
            from,
            to,
            ledgers: ledgers.length,
            parties: partyIds.length,
            vouchers: [...counts].map(([type, count]) => ({ type, count })),
            totalDebit: cents(totalDebit),
            totalCredit: cents(totalCredit),
            openingDifference: cents(ledgers.reduce((s, l) => s + l.opening, 0)),
            currency: tax.currency,
        },
    }
}

/** After a download: keep the names of ledgers that went to Tally for the first time. */
export async function saveIssuedTallyNames(tenantId: string, names: { sourceId: string; name: string }[]): Promise<void> {
    if (names.length) await prisma.tallyLedgerName.createMany({ data: names.map((n) => ({ tenantId, ...n })), skipDuplicates: true })
}
