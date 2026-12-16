import { prisma } from "@/lib/prisma"
import { isUuid } from "@/lib/utils"
import { roundMoney } from "@/lib/gst-engine"
import { statementRange } from "@/lib/statement-range"
import { addressLines } from "@/lib/invoice-standard"
import { CREDIT_APPLICATION_PREFIX, DEPOSIT_APPLICATION_PREFIX, DEPOSIT_REFUND_PREFIX } from "@/lib/ledger"

export type LedgerEntryType = "INVOICE" | "PAYMENT" | "CREDIT_NOTE" | "REFUND" | "OPENING_BALANCE"

export interface StatementLine {
    id: string
    date: string
    type: LedgerEntryType
    reference: string
    description: string
    debit: number
    credit: number
    balance: number
    currency_code: string
}

export const ENTRY_LABEL: Record<string, string> = {
    INVOICE: "Invoice",
    PAYMENT: "Payment",
    CREDIT_NOTE: "Credit note",
    REFUND: "Refund",
    OPENING_BALANCE: "Opening balance",
}

/** A payment's reference in words: credit moves carry internal codes (`DEP-APPLY:<id>`), never shown as they are */
export function paymentLabel(reference: string | null, invoiceNumber?: string | null): string {
    const ref = (reference || "").trim()
    const forInvoice = invoiceNumber ? ` for ${invoiceNumber}` : ""
    if (ref.startsWith(CREDIT_APPLICATION_PREFIX)) return `Credit note ${ref.slice(CREDIT_APPLICATION_PREFIX.length)}${forInvoice}`
    if (ref.startsWith(DEPOSIT_APPLICATION_PREFIX)) return `Security deposit used${forInvoice}`
    if (ref.startsWith(DEPOSIT_REFUND_PREFIX)) return "Security deposit refund"
    return ref || `Payment${forInvoice}`
}

/**
 * A customer's statement entries, oldest first, with document numbers (not ids) and the running balance
 * worked out in date order (the stored one is as of saving, wrong for back-dated entries). Callers check access.
 */
export async function customerStatementLines(tenantId: string, contactId: string): Promise<StatementLine[]> {
    const dbEntries = await prisma.ledgerEntry.findMany({
        where: { contactId, tenantId },
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    })
    const ids = [...new Set(dbEntries.map((e) => e.referenceId).filter((x): x is string => !!x))]
    const [invoiceRefs, paymentRefs, creditRefs] = ids.length
        ? await Promise.all([
            prisma.invoice.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, invoiceNumber: true } }),
            // Payment ids are cuids, credit note ids uuids
            prisma.payment.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, reference: true, invoice: { select: { invoiceNumber: true } } } }),
            prisma.creditNote.findMany({ where: { tenantId, id: { in: ids.filter(isUuid) } }, select: { id: true, creditNoteNumber: true } }),
        ])
        : [[], [], []]
    const refs = new Map<string, string>([
        ...invoiceRefs.map((i) => [i.id, i.invoiceNumber] as [string, string]),
        ...paymentRefs.map((p) => [p.id, paymentLabel(p.reference, p.invoice?.invoiceNumber)] as [string, string]),
        ...creditRefs.map((c) => [c.id, c.creditNoteNumber] as [string, string]),
    ])

    let running = 0
    return dbEntries.map((e) => {
        const amount = Number(e.amount)
        running = roundMoney(running + amount)
        return {
            id: e.id,
            date: e.date.toISOString(),
            type: e.type as LedgerEntryType,
            reference: (e.referenceId && refs.get(e.referenceId)) || "—",
            description: e.description || "",
            debit: amount > 0 ? amount : 0,
            credit: amount < 0 ? Math.abs(amount) : 0,
            balance: running,
            currency_code: e.currencyCode,
        }
    })
}

/** Everything the statement PDF draws, for one customer and an optional date range (yyyy-mm-dd, inclusive) */
export async function customerStatementDocument(tenantId: string, contactId: string, from = "", to = "") {
    const [tenant, contact] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, address: true, phone: true, email: true, logoUrl: true, currencyCode: true } }),
        prisma.contact.findFirst({ where: { id: contactId, tenantId }, select: { id: true, displayName: true, billingAddress: true } }),
    ])
    if (!tenant || !contact) return null
    const range = statementRange(await customerStatementLines(tenantId, contactId), from, to)
    const addr = (v: unknown) => addressLines(v && typeof v === "object" ? (v as Parameters<typeof addressLines>[0]) : null)
    return {
        seller: { name: tenant.name, addressLines: addr(tenant.address), phone: tenant.phone || "", email: tenant.email || "", logo: tenant.logoUrl },
        customer: { name: contact.displayName, addressLines: addr(contact.billingAddress) },
        currency: tenant.currencyCode,
        from,
        to,
        ...range,
    }
}

export type CustomerStatementDocument = NonNullable<Awaited<ReturnType<typeof customerStatementDocument>>>
