import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { createInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createCreditNote } from "@/app/actions/sales/credit-notes"
import { getTaxSummary } from "@/app/actions/finance/tax-summary"
import { groupSales, salesForPeriod } from "@/lib/report-sales"
import { actAs, addUser, createCustomer, createTestTenant } from "./helpers"

const blank = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "" }
const base = (contactId: string, date: string): CreateInvoicePayload => ({
    invoice_number: `INV-${Math.random().toString(36).slice(2, 8)}`, customer_name: "x", customer_email: "", invoice_date: date, valid_until: date, reference: "",
    status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "", supplier_state: "",
    place_of_supply: "", supply_type: "intra", contact_id: contactId, line_items: [],
})

describe("sales reports", () => {
    it("by customer, item and salesperson, after discounts, less returns; total = Tax Summary", async () => {
        const { tenant, user } = await createTestTenant({ country: "AE", currency: "AED" })
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { trn: "100000000000003" } as never } })
        actAs(user)
        const rep = await addUser(tenant.id, "USER")
        const a = await createCustomer(tenant.id, "Alpha")
        const b = await createCustomer(tenant.id, "Beta")
        const laptop = await prisma.product.create({ data: { tenantId: tenant.id, name: "Laptop", type: "PRODUCT", unitPrice: 1000 } as never })

        // Alpha, with the rep: 2 laptops at 1,000 less 10% on the line (1,800) + 1 free-text service 200 = 2,000, then 5% off = 1,900
        const i1 = await createInvoice({ ...base(a.id, "2026-11-05"), salesperson_id: rep.id, discount: 5, discount_type: "PERCENT", line_items: [
            { ...blank, product_id: laptop.id, product_name: "Laptop", qty: 2, unit_price: 1000, tax_percent: 5, discount: 10, discount_type: "PERCENT" },
            { ...blank, product_name: "Setup service", qty: 1, unit_price: 200, tax_percent: 5 },
        ] })
        expect(i1.error).toBeNull()
        // Beta, no salesperson: 1 laptop at 1,000
        expect((await createInvoice({ ...base(b.id, "2026-11-10"), line_items: [{ ...blank, product_id: laptop.id, product_name: "Laptop", qty: 1, unit_price: 1000, tax_percent: 5 }] })).error).toBeNull()
        // Not sales: a draft, a proforma, and an invoice after the period
        expect((await createInvoice({ ...base(b.id, "2026-11-12"), status: "DRAFT", line_items: [{ ...blank, product_name: "x", qty: 1, unit_price: 999, tax_percent: 5 }] })).error).toBeNull()
        expect((await createInvoice({ ...base(b.id, "2026-11-12"), type: "PROFORMA", line_items: [{ ...blank, product_name: "x", qty: 1, unit_price: 777, tax_percent: 5 }] } as never)).error).toBeNull()
        expect((await createInvoice({ ...base(b.id, "2026-12-02"), line_items: [{ ...blank, product_name: "x", qty: 1, unit_price: 555, tax_percent: 5 }] })).error).toBeNull()
        expect(await prisma.invoice.count({ where: { tenantId: tenant.id } })).toBe(5)
        // Alpha returns one laptop (900) on the rep's invoice
        expect(await createCreditNote({ contactId: a.id, invoiceId: i1.id!, issueDate: "2026-11-20", reason: "GOODS_RETURN", items: [{ productId: laptop.id, description: "Laptop", quantity: 1, unitPrice: 900, taxRate: 5 }] } as never)).toMatchObject({ success: true })

        const data = await salesForPeriod(tenant.id, "2026-11-01", "2026-11-30")
        const byCustomer = groupSales(data, "customer")
        expect(byCustomer.map((r) => [r.name, r.count, r.sales, r.returns, r.net])).toEqual([
            ["Alpha", 1, 1900, 900, 1000],
            ["Beta", 1, 1000, 0, 1000],
        ])
        const byPerson = groupSales(data, "salesperson")
        expect(byPerson.map((r) => [r.name, r.sales, r.returns, r.net])).toEqual([
            ["No salesperson", 1000, 0, 1000],
            ["USER User", 1900, 900, 1000],
        ])
        const byItem = groupSales(data, "item")
        // Laptop lines 1,800 and 200 share the 5% off: 1,710 + 190; plus Beta's 1,000
        expect(byItem.map((r) => [r.name, r.qty, r.sales, r.returnsQty, r.returns, r.net])).toEqual([
            ["Laptop", 3, 2710, 1, 900, 1810],
            ["Setup service", 1, 190, 0, 0, 190],
        ])
        // Every grouping adds up to the same totals, and they match the Tax Summary
        const total = (rows: { sales: number; returns: number }[]) => [rows.reduce((s, r) => s + r.sales, 0), rows.reduce((s, r) => s + r.returns, 0)]
        expect(total(byItem)).toEqual(total(byCustomer))
        expect(total(byPerson)).toEqual(total(byCustomer))
        const ts = await getTaxSummary({ from: "2026-11-01", to: "2026-11-30" })
        expect(ts.sales.taxable).toBeCloseTo(2900, 2)
        expect(ts.creditNotes.taxable).toBeCloseTo(900, 2)

        // An invoice saved without lines (older data) still counts by item, under its own row
        await prisma.invoice.create({ data: { tenantId: tenant.id, contactId: b.id, invoiceNumber: "OLD-1", type: "TAX_INVOICE", status: "SENT", invoiceDate: new Date("2026-11-15T00:00:00Z"), dueDate: new Date("2026-11-15T00:00:00Z"), billTo: {}, subtotal: 400, taxAmount: 20, discount: 0, total: 420, currencyCode: "AED" } as never })
        const withOld = await salesForPeriod(tenant.id, "2026-11-01", "2026-11-30")
        expect(groupSales(withOld, "item").find((r) => r.name === "Without item lines")).toMatchObject({ qty: 0, sales: 400 })
        expect(total(groupSales(withOld, "item"))).toEqual(total(groupSales(withOld, "customer")))

        // A free-text return meets its sale on one row; an unlinked credit note is its own salesperson row
        expect(await createCreditNote({ contactId: b.id, issueDate: "2026-11-25", reason: "GOODS_RETURN", items: [{ description: "Setup service — refund", quantity: 1, unitPrice: 50, taxRate: 5 }] } as never)).toMatchObject({ success: true })
        const later = await salesForPeriod(tenant.id, "2026-11-01", "2026-11-30")
        expect(groupSales(later, "item").find((r) => r.name === "Setup service")).toMatchObject({ sales: 190, returns: 50, net: 140 })
        expect(groupSales(later, "salesperson").find((r) => r.name === "Returns without an invoice")).toMatchObject({ sales: 0, returns: 50 })

        // Tax Summary in the business's currency: a USD invoice at its locked rate counts in AED; a document with no rate is left out and counted
        const usd = await createInvoice({ ...base(b.id, "2026-11-26"), line_items: [{ ...blank, product_name: "Export", qty: 1, unit_price: 100, tax_percent: 5 }] })
        await prisma.invoice.update({ where: { id: usd.id! }, data: { currencyCode: "USD", exchangeRate: 3.6725 } })
        const vendor = await createCustomer(tenant.id, "Vendor")
        await prisma.bill.create({ data: { tenantId: tenant.id, contactId: vendor.id, billNumber: "B-XXX", status: "OPEN", billDate: new Date("2026-11-26T00:00:00Z"), dueDate: new Date("2026-11-26T00:00:00Z"), subtotal: 10, taxAmount: 1, total: 11, currencyCode: "XXX" } as never })
        const ts2 = await getTaxSummary({ from: "2026-11-01", to: "2026-11-30" })
        expect(ts2.sales.taxable).toBeCloseTo(2900 + 367.25, 2)
        expect(ts2.sales.tax).toBeCloseTo(ts.sales.tax + 18.36, 1)
        expect(ts2.purchases.billCount).toBe(0)
        expect([ts2.converted, ts2.unconverted]).toEqual([1, 1])

        const other = await createTestTenant()
        expect((await salesForPeriod(other.tenant.id, "2026-11-01", "2026-11-30")).sales).toEqual([])
    })
})
