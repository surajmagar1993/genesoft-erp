import { computeLineItemGst, invoiceDiscountFraction, lineNetAmount, roundMoney, type DiscountKind, type SupplyType } from "@/lib/gst-engine"
/**
 * Quote / sales order lines → line totals and header totals, worked out on
 * the server (browser totals are never trusted). line_total is before tax,
 * as the screens show it; the header total is subtotal + tax − discount.
 */
export interface DocumentLineInput {
    product_name: string
    description?: string | null
    qty: number
    unit_price: number
    tax_percent: number
    /** The line's own discount (taken off before the document discount and tax) */
    discount?: number
    discount_type?: DiscountKind
}

const round2 = roundMoney
const lineKind = (v: unknown): DiscountKind => (v === "FIXED" ? "FIXED" : "PERCENT")

/**
 * `supplyType`: how Indian GST is split ("intra" = CGST + SGST, each rounded on
 * its own, like on invoices; "inter" = IGST); anything else is one tax line.
 */
export function documentTotals(lines: DocumentLineInput[], discount: number, discountType: "PERCENT" | "FIXED", supplyType: SupplyType = "single") {
    const d = Number(discount || 0)
    if (!Number.isFinite(d) || d < 0) throw new Error("Discount must be zero or more")
    // The discount comes off before tax, the same way as on invoices (invoiceDiscountFraction)
    const fraction = invoiceDiscountFraction(lines.map((li) => ({ qty: Number(li.qty) || 0, unitPrice: Number(li.unit_price) || 0, discount: Number(li.discount) || 0, discountType: lineKind(li.discount_type) })), d, discountType)
    let subtotal = 0
    let taxAmount = 0
    const items = lines.map((li, i) => {
        const qty = Number(li.qty)
        const price = Number(li.unit_price)
        const rate = Number(li.tax_percent ?? 0)
        if (!li.product_name?.trim()) throw new Error(`Line ${i + 1}: enter an item name`)
        if (!Number.isFinite(qty) || qty <= 0) throw new Error(`Line ${i + 1}: quantity must be more than 0`)
        if (!Number.isFinite(price) || price < 0) throw new Error(`Line ${i + 1}: price must be zero or more`)
        if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new Error(`Line ${i + 1}: tax must be between 0 and 100%`)
        const lineDiscount = round2(Number(li.discount ?? 0)) // cents, as saved
        const kind = lineKind(li.discount_type)
        if (!Number.isFinite(lineDiscount) || lineDiscount < 0) throw new Error(`Line ${i + 1}: discount must be zero or more`)
        if (kind === "PERCENT" && lineDiscount > 100) throw new Error(`Line ${i + 1}: discount can't be more than 100%`)
        if (kind === "FIXED" && lineDiscount > qty * price) throw new Error(`Line ${i + 1}: discount can't be more than the line`)
        const lineTotal = lineNetAmount(qty, price, lineDiscount, kind)
        subtotal += lineTotal
        // Same line maths as invoices (computeLineItemGst), so a quote and the invoice made from it agree to the paisa
        taxAmount += computeLineItemGst(qty, price, rate, supplyType, fraction, lineDiscount, kind).totalTaxAmount
        return { product_name: li.product_name, description: li.description || null, qty, unit_price: price, tax_percent: rate, discount: lineDiscount, discount_type: kind, line_total: lineTotal }
    })
    const discountValue = round2(subtotal * fraction)
    return { items, subtotal: round2(subtotal), taxAmount: round2(taxAmount), total: round2(subtotal + taxAmount - discountValue) }
}
