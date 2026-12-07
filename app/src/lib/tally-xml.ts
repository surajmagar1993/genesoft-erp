/**
 * TallyPrime XML (Gateway of Tally → Import → Masters / Transactions), pure functions.
 * Amounts here are "debit positive"; Tally writes debits as negative amounts with
 * ISDEEMEDPOSITIVE Yes and credits as positive with No. Read by `tally-export.ts`.
 */

export type TallyVoucherType = "Sales" | "Credit Note" | "Purchase" | "Debit Note" | "Receipt" | "Payment" | "Contra" | "Journal"
export type TallyBillType = "New Ref" | "Agst Ref" | "On Account"

export interface TallyLedger {
    name: string
    parent: string
    /** Opening balance on the first day of the export, debit positive */
    opening: number
    billWise?: boolean
    /** Open documents making up a party's opening balance (debit positive) */
    bills?: { name: string; date: string; amount: number }[]
    address?: string[]
    state?: string
    country?: string
    pincode?: string
    gstin?: string
    gstRegistration?: "Regular" | "Unregistered"
    dutyHead?: "Central Tax" | "State Tax" | "Integrated Tax"
}

export interface TallyEntry {
    ledger: string
    /** Debit positive */
    amount: number
    party?: boolean
    cashOrBank?: boolean
    bill?: { type: TallyBillType; name?: string }
}

export interface TallyVoucher {
    remoteId: string
    type: TallyVoucherType
    /** YYYY-MM-DD */
    date: string
    number: string
    /** The document it belongs to (for a payment, the invoice or bill it pays) */
    reference?: string
    narration: string
    entries: TallyEntry[]
}

export const cents = (n: number) => Math.round(n * 100) / 100

/** Tally's own group for an account, from the role it plays in the ledger, else its type */
export function tallyGroupFor(type: string, role: string | null): string {
    switch (role) {
        case "CASH": return "Cash-in-Hand"
        case "BANK": return "Bank Accounts"
        case "BANK_OD": return "Bank OD A/c"
        case "AR": return "Sundry Debtors"
        case "AP": return "Sundry Creditors"
        case "INPUT_TAX": case "OUTPUT_TAX": case "CGST": case "SGST": case "IGST": return "Duties & Taxes"
        case "SALES": case "SALES_RETURNS": return "Sales Accounts"
        case "COGS": case "PURCHASES": return "Purchase Accounts"
        case "RETAINED_EARNINGS": return "Reserves & Surplus"
    }
    return ({ ASSET: "Current Assets", LIABILITY: "Current Liabilities", EQUITY: "Capital Account", REVENUE: "Indirect Incomes", EXPENSE: "Indirect Expenses" } as Record<string, string>)[type] ?? "Suspense A/c"
}

/** Ledgers Tally already has, which a customer or supplier must not merge into */
const RESERVED = ["Profit & Loss A/c", "Cash"]

/**
 * Ledger names, unique the way Tally compares them (case and spaces ignored).
 * Accounts keep their name (or "Name (code)" when taken); a party whose name is taken gets a
 * piece of its own id ("Acme (3f9c2a)"), so the suffix stays with that record. Pass every account
 * and every contact, oldest first: the oldest keeps the plain name.
 * shortcut: deleting or renaming the oldest of two same-named contacts gives the other the plain name in the next export; save issued names if CAs hit that
 */
export function ledgerNames(
    accounts: { id: string; code: string; name: string }[],
    parties: { id: string; name: string }[],
    issued: Map<string, string> = new Map()
): Map<string, string> {
    const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase()
    const taken = new Set<string>(["profit & loss a/c"])
    const out = new Map<string, string>()
    // Names already sent to Tally stay, even after a rename; the rest are worked out around them
    for (const [id, name] of issued) {
        if (taken.has(key(name))) continue
        taken.add(key(name))
        out.set(id, name)
    }
    const claim = (id: string, wanted: string, alt: (n: number) => string) => {
        if (out.has(id)) return
        let name = wanted
        for (let n = 1; taken.has(key(name)); n++) name = alt(n)
        taken.add(key(name))
        out.set(id, name)
    }
    for (const a of accounts) {
        const base = a.name.trim() || a.code
        claim(a.id, base, (n) => (n === 1 ? `${base} (${a.code})` : `${base} (${a.code}-${n})`))
    }
    for (const r of RESERVED) taken.add(key(r))
    for (const p of parties) {
        const base = p.name.trim().replace(/\s+/g, " ") || "Customer"
        const tag = p.id.replace(/[^a-z0-9]/gi, "")
        claim(p.id, base, (n) => `${base} (${tag.slice(0, 5 + n)})`)
    }
    return out
}

/** Voucher type: documents by kind (an invoice that credits the customer is a credit note), the rest by their cash and bank lines */
export function voucherTypeFor(sourceType: string, sourceId: string | null, entries: TallyEntry[]): TallyVoucherType {
    const id = sourceId ?? ""
    const partySide = cents(entries.filter((e) => e.party).reduce((s, e) => s + e.amount, 0))
    if (sourceType === "INVOICE") return id.startsWith("credit-note:") || partySide < 0 ? "Credit Note" : "Sales"
    if (sourceType === "BILL") return id.startsWith("vendor-credit:") || partySide > 0 ? "Debit Note" : "Purchase"
    const cash = entries.filter((e) => e.cashOrBank)
    if (cash.length === 0) return "Journal"
    if (cash.length === entries.length) return "Contra"
    const net = cents(cash.reduce((s, e) => s + e.amount, 0))
    return net > 0 ? "Receipt" : net < 0 ? "Payment" : "Journal"
}

/* ───────────── XML ───────────── */

// XML 1.0 can't carry most control characters at all
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g
export function xmlText(s: string | number): string {
    return String(s).replace(INVALID_XML, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;")
}

const tallyDate = (ymd: string) => ymd.replaceAll("-", "")
/** Debit positive → Tally's sign (debit negative) */
const tallyAmount = (debit: number) => {
    const v = cents(-debit)
    return (v === 0 ? 0 : v).toFixed(2)
}
const tag = (name: string, value: string | number | undefined | null) => (value === undefined || value === null || value === "" ? "" : `<${name}>${xmlText(value)}</${name}>`)

function envelope(report: "All Masters" | "Vouchers", messages: string[]): string {
    return [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<ENVELOPE>`,
        `<HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>`,
        `<BODY><IMPORTDATA>`,
        `<REQUESTDESC><REPORTNAME>${report}</REPORTNAME></REQUESTDESC>`,
        `<REQUESTDATA>`,
        ...messages.map((m) => `<TALLYMESSAGE xmlns:UDF="TallyUDF">${m}</TALLYMESSAGE>`),
        `</REQUESTDATA>`,
        `</IMPORTDATA></BODY>`,
        `</ENVELOPE>`,
        ``,
    ].join("\n")
}

export function tallyMastersXml(ledgers: TallyLedger[]): string {
    return envelope("All Masters", ledgers.map((l) => [
        `<LEDGER NAME="${xmlText(l.name)}" ACTION="Create">`,
        `<NAME.LIST><NAME>${xmlText(l.name)}</NAME></NAME.LIST>`,
        tag("PARENT", l.parent),
        tag("ISBILLWISEON", l.billWise ? "Yes" : "No"),
        tag("OPENINGBALANCE", tallyAmount(l.opening)),
        l.address?.length ? `<ADDRESS.LIST>${l.address.map((a) => tag("ADDRESS", a)).join("")}</ADDRESS.LIST>` : "",
        tag("LEDSTATENAME", l.state),
        tag("COUNTRYNAME", l.country),
        tag("PINCODE", l.pincode),
        tag("GSTREGISTRATIONTYPE", l.gstRegistration),
        tag("PARTYGSTIN", l.gstin),
        l.dutyHead ? `<TAXTYPE>GST</TAXTYPE>${tag("GSTDUTYHEAD", l.dutyHead)}` : "",
        ...(l.bills ?? []).map((b) => `<BILLALLOCATIONS.LIST>${tag("NAME", b.name)}${tag("BILLDATE", tallyDate(b.date))}${tag("OPENINGBALANCE", tallyAmount(b.amount))}</BILLALLOCATIONS.LIST>`),
        `</LEDGER>`,
    ].join("")))
}

export function tallyVouchersXml(vouchers: TallyVoucher[]): string {
    return envelope("Vouchers", vouchers.map((v) => {
        // Party first, as Tally shows it; then debits before credits
        const entries = [...v.entries].sort((a, b) => Number(!!b.party) - Number(!!a.party) || b.amount - a.amount)
        const party = entries.find((e) => e.party)?.ledger
        return [
            `<VOUCHER REMOTEID="${xmlText(v.remoteId)}" VCHTYPE="${xmlText(v.type)}" ACTION="Create" OBJVIEW="Accounting Voucher View">`,
            tag("DATE", tallyDate(v.date)),
            tag("EFFECTIVEDATE", tallyDate(v.date)),
            tag("VOUCHERTYPENAME", v.type),
            tag("VOUCHERNUMBER", v.number),
            tag("REFERENCE", v.reference ?? v.number),
            tag("PARTYLEDGERNAME", party),
            tag("NARRATION", v.narration),
            `<ISINVOICE>No</ISINVOICE>`,
            `<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>`,
            ...entries.map((e) => [
                `<ALLLEDGERENTRIES.LIST>`,
                tag("LEDGERNAME", e.ledger),
                tag("ISDEEMEDPOSITIVE", e.amount > 0 ? "Yes" : "No"),
                tag("ISPARTYLEDGER", e.party ? "Yes" : "No"),
                tag("AMOUNT", tallyAmount(e.amount)),
                e.bill ? `<BILLALLOCATIONS.LIST>${e.bill.type === "On Account" ? "" : tag("NAME", e.bill.name)}${tag("BILLTYPE", e.bill.type)}${tag("AMOUNT", tallyAmount(e.amount))}</BILLALLOCATIONS.LIST>` : "",
                `</ALLLEDGERENTRIES.LIST>`,
            ].join("")),
            `</VOUCHER>`,
        ].join("")
    }))
}
