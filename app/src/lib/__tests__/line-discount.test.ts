import { describe, expect, it } from "vitest"
import { computeHsnSummary, computeInvoiceGstSummary, computeLineItemGst, invoiceDiscountFraction, lineDiscountAmount, lineNetAmount } from "@/lib/gst-engine"
import { documentTotals } from "@/lib/document-totals"
import { documentDiscountError, documentLinesError } from "@/lib/invoice-input"

describe("a discount on each line", () => {
    it("takes a percentage or a fixed amount off qty × price, never more than the line", () => {
        expect(lineDiscountAmount(2, 500, 10, "PERCENT")).toBe(100)
        expect(lineDiscountAmount(2, 500, 150, "FIXED")).toBe(150)
        expect(lineDiscountAmount(2, 500, 5000, "FIXED")).toBe(1000)
        expect(lineDiscountAmount(2, 500, 250, "PERCENT")).toBe(1000)
        expect(lineDiscountAmount(2, 500, 0)).toBe(0)
        expect(lineDiscountAmount(2, 500, -5)).toBe(0)
        expect(lineNetAmount(3, 333.33, 10, "PERCENT")).toBe(899.99) // 999.99 − 100.00 (99.999 rounded)
    })

    it("tax is charged on the line after its discount (10% off 1,000 at 18%: tax 162)", () => {
        const g = computeLineItemGst(1, 1000, 18, "intra", 0, 10, "PERCENT")
        expect(g).toMatchObject({ taxableAmount: 900, cgstAmount: 81, sgstAmount: 81, totalTaxAmount: 162, lineTotal: 1062 })
    })

    it("the document discount is shared over the lines after their own discounts", () => {
        const lines = [
            { qty: 1, unitPrice: 1000, gstRate: 18, discount: 100, discountType: "FIXED" as const },
            { qty: 1, unitPrice: 1000, gstRate: 18 },
        ]
        expect(invoiceDiscountFraction(lines, 190, "FIXED")).toBeCloseTo(0.1)
        const s = computeInvoiceGstSummary(lines, "single", 10, "PERCENT")
        // subtotal 900 + 1,000 = 1,900; 10% off = 190; tax 18% of 1,710 = 307.80
        expect(s).toMatchObject({ subtotal: 1900, discountAmount: 190, vatTotal: 307.8, grandTotal: 2017.8 })
        const hsn = computeHsnSummary([{ ...lines[0], hsnSac: "9983" }], "inter", invoiceDiscountFraction(lines, 10, "PERCENT"))
        expect(hsn[0]).toMatchObject({ taxableAmount: 810, igstAmount: 145.8 })
    })

    it("lines without a discount add up exactly as before", () => {
        const before = computeInvoiceGstSummary([{ qty: 3, unitPrice: 333.33, gstRate: 18 }], "intra", 5, "PERCENT")
        const after = computeInvoiceGstSummary([{ qty: 3, unitPrice: 333.33, gstRate: 18, discount: 0, discountType: "PERCENT" }], "intra", 5, "PERCENT")
        expect(after).toEqual(before)
    })

    it("quotes and orders use the same maths, line_total after the line's discount", () => {
        const t = documentTotals([{ product_name: "A", qty: 1, unit_price: 1000, tax_percent: 18, discount: 10, discount_type: "PERCENT" }], 0, "PERCENT", "intra")
        expect(t).toMatchObject({ subtotal: 900, taxAmount: 162, total: 1062 })
        expect(t.items[0]).toMatchObject({ line_total: 900, discount: 10, discount_type: "PERCENT" })
        expect(() => documentTotals([{ product_name: "A", qty: 1, unit_price: 100, tax_percent: 0, discount: 101, discount_type: "PERCENT" }], 0, "PERCENT")).toThrow(/more than 100%/)
        expect(() => documentTotals([{ product_name: "A", qty: 1, unit_price: 100, tax_percent: 0, discount: 150, discount_type: "FIXED" }], 0, "PERCENT")).toThrow(/more than the line/)
    })

    it("the server refuses bad line discounts, and a fixed document discount counts lines after theirs", () => {
        expect(documentLinesError([{ qty: 1, unit_price: 100, discount: -1 }])).toMatch(/zero or more/)
        expect(documentLinesError([{ qty: 1, unit_price: 100, discount: 101 }])).toMatch(/more than the line/)
        expect(documentLinesError([{ qty: 1, unit_price: 100, discount: 150, discount_type: "FIXED" }])).toMatch(/more than the line/)
        expect(documentLinesError([{ qty: 1, unit_price: 100, discount: "5" }])).toMatch(/zero or more/)
        expect(documentLinesError([{ qty: 1, unit_price: 100, discount: 100, discount_type: "FIXED" }])).toBeNull()
        expect(documentDiscountError([{ qty: 1, unit_price: 100, discount: 50 }], 60, "FIXED")).toMatch(/more than the total/)
        expect(documentDiscountError([{ qty: 1, unit_price: 100, discount: 50 }], 50, "FIXED")).toBeNull()
    })
})
