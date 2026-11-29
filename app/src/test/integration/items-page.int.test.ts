import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { createInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createProduct, getProductDetail } from "@/app/actions/sales/products"
import { loadProductList } from "@/app/(dashboard)/sales/products/product-list-data"
import { uniformAccess } from "@/lib/access"
import { actAs, addUser, createCustomer, createTestTenant } from "./helpers"

describe("items page", () => {
    it("list views split goods, services, low stock and inactive; the item shows stock, sales, purchases and last purchase price", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const mk = async (name: string, type: "PRODUCT" | "SERVICE", stock_qty: number, is_active = true) =>
            (await createProduct({ name, type, unit_price: 100, unit: "Nos", stock_qty, is_active, currency: "", category: "", brand: "", model_no: "", serial_no: "", sku: "", hsn_sac_code: "", description: "", custom_attributes: {}, tax_group_id: null } as never)).id!
        const cable = await mk("Cable", "PRODUCT", 50)
        await mk("Fuse", "PRODUCT", 2)
        await mk("Repair", "SERVICE", 0)
        await mk("Old part", "PRODUCT", 10, false)

        const names = async (view: string) => (await loadProductList({ view })).products.map((p) => p.name)
        expect(await names("goods")).toEqual(["Cable", "Fuse", "Old part"])
        expect(await names("services")).toEqual(["Repair"])
        expect(await names("low")).toEqual(["Fuse"])
        expect(await names("inactive")).toEqual(["Old part"])
        expect((await loadProductList({ search: "cab" })).products.map((p) => p.name)).toEqual(["Cable"])

        const customer = await createCustomer(tenant.id)
        await createInvoice({
            invoice_number: "", customer_name: "Acme", customer_email: "", invoice_date: "2026-10-01", valid_until: "2026-10-31", reference: "",
            status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "",
            supplier_state: "", place_of_supply: "Maharashtra", supply_type: "intra", contact_id: customer.id,
            line_items: [{ cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "", product_id: cable, product_name: "Cable", qty: 3, unit_price: 120, tax_percent: 18 }],
        } as CreateInvoicePayload)
        const vendor = await createCustomer(tenant.id, "Supplier")
        const bill = await prisma.bill.create({ data: { tenantId: tenant.id, contactId: vendor.id, billNumber: "B-9", status: "OPEN", billDate: new Date("2026-09-01"), subtotal: 700, total: 700, currencyCode: "INR" } })
        await prisma.billItem.create({ data: { billId: bill.id, productId: cable, description: "Cable", quantity: 10, unitPrice: 70, lineTotal: 700 } })

        // Neither a proforma nor a draft bill counts
        await createInvoice({
            invoice_number: "", customer_name: "Acme", customer_email: "", invoice_date: "2026-10-02", valid_until: "2026-10-31", reference: "",
            status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "",
            supplier_state: "", place_of_supply: "Maharashtra", supply_type: "intra", contact_id: customer.id, type: "PROFORMA",
            line_items: [{ cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "", product_id: cable, product_name: "Cable", qty: 50, unit_price: 120, tax_percent: 18 }],
        } as CreateInvoicePayload)
        const draft = await prisma.bill.create({ data: { tenantId: tenant.id, contactId: vendor.id, billNumber: "B-10", status: "DRAFT", billDate: new Date("2026-09-20"), subtotal: 9999, total: 9999, currencyCode: "INR" } })
        await prisma.billItem.create({ data: { billId: draft.id, productId: cable, description: "Cable", quantity: 1, unitPrice: 9999, lineTotal: 9999 } })

        const d = (await getProductDetail(cable))!
        expect(d.sales).toEqual([expect.objectContaining({ party: "Acme Buyer", quantity: 3, unitPrice: 120 })])
        expect(d.purchases).toEqual([expect.objectContaining({ number: "B-9", party: "Supplier", quantity: 10 })])
        expect(d.lastPurchasePrice).toEqual({ amount: 70, currency: "INR" })
        expect(d.unitsSold).toBe(3)
        expect(d.taxRate).toBe(18)
        expect(await getProductDetail("nope")).toBeNull()

        // Sales-only members don't see supplier bills or costs
        const seller = await addUser(tenant.id, "USER")
        const settings = (await prisma.tenant.findUniqueOrThrow({ where: { id: tenant.id } })).settings as Record<string, unknown>
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { ...settings, team: { access: { [seller.id]: { ...uniformAccess("NONE"), sales: "EDIT" } } } } } })
        actAs(seller)
        expect(await getProductDetail(cable)).toMatchObject({ purchases: null, lastPurchasePrice: null, unitsSold: 3 })
    })
})
