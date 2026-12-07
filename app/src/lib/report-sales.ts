import { prisma } from "@/lib/prisma"
import { lineNetAmount, roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { tenantTimeZone } from "@/lib/timezone"
import { docDay, widenedRange } from "@/lib/ageing"
import { splitLineDescription } from "@/lib/invoice-mapper"

/**
 * Sales for a period (Phase 4 Step 3): issued tax invoices dated in it (no drafts, proformas or cancelled) and
 * credit notes issued in it as returns. Amounts are before tax, after line and document discounts, in the
 * business's currency at each document's locked rate. Same documents as the Tax Summary, so for a business in one
 * currency its taxable sales equal the sales here (the Tax Summary doesn't convert other currencies yet).
 */
export interface SaleItem { key: string; name: string; qty: number; amount: number }
export interface SaleDoc { contactId: string; customer: string; salespersonId: string | null; salesperson: string; amount: number; items: SaleItem[] }

const NO_SALESPERSON = "No salesperson"
const UNLINKED_RETURN = "Returns without an invoice"
const memberName = (u: { fullName: string | null } | null) => (u ? u.fullName?.trim() || "Unnamed member" : NO_SALESPERSON)
/** Items from the catalogue group by product; free-text lines by their name */
const itemKey = (productId: string | null, name: string) => (productId ? `p:${productId}` : `t:${name.trim().toLowerCase()}`)

export async function salesForPeriod(tenantId: string, from: string, to: string): Promise<{ sales: SaleDoc[]; returns: SaleDoc[]; base: string; unconverted: number }> {
    const window = widenedRange(from, to)
    const [tenant, timeZone, invoicesAll, creditsAll] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
        tenantTimeZone(tenantId),
        prisma.invoice.findMany({
            where: { tenantId, type: "TAX_INVOICE", status: { notIn: ["DRAFT", "CANCELLED"] }, invoiceDate: window },
            select: {
                id: true, kind: true, invoiceDate: true, subtotal: true, discount: true, currencyCode: true, exchangeRate: true, contactId: true, salespersonId: true,
                contact: { select: { displayName: true } }, salesperson: { select: { fullName: true } },
                items: { select: { productId: true, description: true, quantity: true, unitPrice: true, discount: true, discountType: true, product: { select: { name: true } } } },
            },
        }),
        prisma.creditNote.findMany({
            // A credit note on a cancelled invoice isn't a return of anything still counted as sold
            where: { tenantId, status: { notIn: ["DRAFT", "VOID"] }, issueDate: window, OR: [{ invoiceId: null }, { invoice: { status: { not: "CANCELLED" } } }] },
            select: {
                id: true, issueDate: true, subtotal: true, currencyCode: true, exchangeRate: true, contactId: true,
                contact: { select: { displayName: true } },
                invoice: { select: { salespersonId: true, salesperson: { select: { fullName: true } } } },
                items: { select: { productId: true, description: true, quantity: true, unitPrice: true, product: { select: { name: true } } } },
            },
        }),
    ])
    const base = tenant?.currencyCode ?? ""
    const live = new Map<string, Promise<number | null>>()
    const rateOf = (currency: string, stored: unknown) => {
        if (currency === base || stored != null) return toBaseRate(currency, base, stored)
        if (!live.has(currency)) live.set(currency, toBaseRate(currency, base, null))
        return live.get(currency)!
    }
    const inPeriod = (d: Date) => { const day = docDay(d, timeZone); return day >= from && day <= to }
    let unconverted = 0

    /** Its lines with their shares of the amount; a document saved without lines (older data) gets one row, so item totals still equal the others */
    const itemsOf = (amount: number, lines: { key: string; name: string; qty: number; net: number }[]): SaleItem[] => {
        if (!lines.length) return [{ key: "none", name: "Without item lines", qty: 0, amount }]
        const parts = share(amount, lines.map((l) => l.net))
        return lines.map((l, i) => ({ key: l.key, name: l.name, qty: l.qty, amount: parts[i] }))
    }

    /** Shares `total` over lines in proportion to `weights`, the last line taking the rounding, so they add up exactly */
    const share = (total: number, weights: number[]) => {
        const sum = weights.reduce((s, w) => s + w, 0)
        let left = total
        return weights.map((w, i) => {
            if (i === weights.length - 1) return roundMoney(left)
            const part = sum > 0 ? roundMoney((total * w) / sum) : 0
            left -= part
            return part
        })
    }

    const sales: SaleDoc[] = []
    for (const inv of invoicesAll) {
        if (!inPeriod(inv.invoiceDate)) continue
        const rate = await rateOf(inv.currencyCode, inv.exchangeRate)
        if (rate === null) { unconverted++; continue }
        // Before tax, after the line discounts and the document discount (the saved discount is its amount)
        const amount = roundMoney((Number(inv.subtotal) - Number(inv.discount)) * rate)
        const lines = inv.items.map((li) => {
            const name = li.product?.name || splitLineDescription(li.description, inv.kind !== "STANDARD").name || "Item"
            return { key: itemKey(li.productId, name), name, qty: Number(li.quantity), net: lineNetAmount(Number(li.quantity), Number(li.unitPrice), Number(li.discount), li.discountType) }
        })
        sales.push({
            contactId: inv.contactId, customer: inv.contact?.displayName || "Customer", salespersonId: inv.salespersonId, salesperson: memberName(inv.salespersonId ? inv.salesperson : null),
            amount, items: itemsOf(amount, lines),
        })
    }
    const returns: SaleDoc[] = []
    for (const cn of creditsAll) {
        if (!inPeriod(cn.issueDate)) continue
        const rate = await rateOf(cn.currencyCode, cn.exchangeRate)
        if (rate === null) { unconverted++; continue }
        const amount = roundMoney(Number(cn.subtotal) * rate)
        const lines = cn.items.map((li) => {
            // Named like invoice lines ("Name — details"), so a free-text return meets its sale on one row
            const name = li.product?.name || li.description.split(" — ")[0].trim() || "Item"
            return { key: itemKey(li.productId, name), name, qty: Number(li.quantity), net: Number(li.quantity) * Number(li.unitPrice) }
        })
        const sp = cn.invoice?.salespersonId ?? null
        returns.push({
            contactId: cn.contactId, customer: cn.contact?.displayName || "Customer",
            // Who sold it is known only through the invoice; an unlinked credit note gets its own row
            salespersonId: cn.invoice ? sp : "unlinked", salesperson: cn.invoice ? memberName(sp ? cn.invoice.salesperson : null) : UNLINKED_RETURN,
            amount, items: itemsOf(amount, lines),
        })
    }
    return { sales, returns, base, unconverted }
}

export interface SalesRow { key: string; name: string; count: number; qty: number; sales: number; returnsQty: number; returns: number; net: number }

/** Sales and returns grouped by customer, salesperson or item; largest net sales first */
export function groupSales(data: { sales: SaleDoc[]; returns: SaleDoc[] }, by: "customer" | "salesperson" | "item"): SalesRow[] {
    const map = new Map<string, SalesRow>()
    const row = (key: string, name: string) => {
        const r = map.get(key) ?? { key, name, count: 0, qty: 0, sales: 0, returnsQty: 0, returns: 0, net: 0 }
        map.set(key, r)
        return r
    }
    const keyOf = (d: SaleDoc) => (by === "customer" ? { key: d.contactId, name: d.customer } : { key: d.salespersonId ?? "none", name: d.salesperson })
    for (const d of data.sales) {
        if (by === "item") for (const it of d.items) { const r = row(it.key, it.name); r.count++; r.qty += it.qty; r.sales += it.amount }
        else { const k = keyOf(d); const r = row(k.key, k.name); r.count++; r.sales += d.amount }
    }
    for (const d of data.returns) {
        if (by === "item") for (const it of d.items) { const r = row(it.key, it.name); r.returnsQty += it.qty; r.returns += it.amount }
        else { const k = keyOf(d); row(k.key, k.name).returns += d.amount }
    }
    return [...map.values()]
        .map((r) => ({ ...r, qty: roundMoney(r.qty), returnsQty: roundMoney(r.returnsQty), sales: roundMoney(r.sales), returns: roundMoney(r.returns), net: roundMoney(r.sales - r.returns) }))
        .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name))
}
