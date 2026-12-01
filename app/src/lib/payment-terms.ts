/** Payment terms: how the due date follows from the document date. Dates are calendar days ("YYYY-MM-DD"). */

export const PAYMENT_TERMS = [
    { code: "DUE_ON_RECEIPT", label: "Due on receipt" },
    { code: "NET_15", label: "Net 15" },
    { code: "NET_30", label: "Net 30" },
    { code: "NET_45", label: "Net 45" },
    { code: "NET_60", label: "Net 60" },
    { code: "END_OF_MONTH", label: "Due end of month" },
    { code: "END_OF_NEXT_MONTH", label: "Due end of next month" },
    { code: "CUSTOM", label: "Custom" },
] as const

export type PaymentTerms = (typeof PAYMENT_TERMS)[number]["code"]

const CODES = new Set<string>(PAYMENT_TERMS.map((t) => t.code))

/** A saved or submitted value as terms, or null when it isn't one */
export function parsePaymentTerms(raw: unknown): PaymentTerms | null {
    return typeof raw === "string" && CODES.has(raw) ? (raw as PaymentTerms) : null
}

/** Terms usable as a customer's or the business's default: Custom (a typed date) can't be one */
export function parseDefaultTerms(raw: unknown): Exclude<PaymentTerms, "CUSTOM"> | null {
    const t = parsePaymentTerms(raw)
    return t === "CUSTOM" ? null : t
}

export function paymentTermsName(code: PaymentTerms): string {
    return PAYMENT_TERMS.find((t) => t.code === code)!.label
}

const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** Due date for these terms from the document date; null for Custom or an unreadable date */
export function dueDateFor(terms: PaymentTerms, docDate: string): string | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(docDate)
    if (!m || terms === "CUSTOM") return null
    const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])]
    const start = new Date(Date.UTC(y, mo, d))
    if (start.getUTCMonth() !== mo) return null // e.g. 2026-02-30
    switch (terms) {
        case "DUE_ON_RECEIPT":
            return ymd(start)
        case "END_OF_MONTH":
            return ymd(new Date(Date.UTC(y, mo + 1, 0)))
        case "END_OF_NEXT_MONTH":
            return ymd(new Date(Date.UTC(y, mo + 2, 0)))
        default:
            return ymd(new Date(Date.UTC(y, mo, d + Number(terms.slice(4)))))
    }
}

/** The terms that give exactly this due date, else Custom (a due date typed by hand) */
export function termsForDates(docDate: string, dueDate: string, preferred?: PaymentTerms | null): PaymentTerms {
    if (preferred && preferred !== "CUSTOM" && dueDateFor(preferred, docDate) === dueDate) return preferred
    const hit = PAYMENT_TERMS.find((t) => t.code !== "CUSTOM" && dueDateFor(t.code, docDate) === dueDate)
    return hit ? hit.code : "CUSTOM"
}

/** An invoice with no terms is due when issued ("Due on receipt"): the due date is always saved (migration 17) */
export const dueOnReceipt = (issued: Date) => ({ invoiceDate: issued, dueDate: issued })
