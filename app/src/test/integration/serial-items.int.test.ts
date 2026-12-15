import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { addItemSerials, deleteItemSerial, getItemSerials, keepStockOf, restoreSerials, setSerialsMaintenance, startSerialTracking, stopSerialTracking, transferSerials, writeOffSerials } from "@/app/actions/serials"
import { adjustStock } from "@/app/actions/inventory"
import { createProduct, getProductsForDocuments, updateProduct } from "@/app/actions/sales/products"
import { createInvoice, deleteInvoice, getInvoiceById, updateInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createCreditNote, voidCreditNote } from "@/app/actions/sales/credit-notes"
import { saveRentalInvoice, receiveRentalUnits } from "@/lib/rental-invoices"
import { mergeModelGroup, modelGroups } from "@/lib/merge-model-items"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const failure = (r: unknown) => { try { unwrap(r as never); return "" } catch (e) { return e instanceof Error ? e.message : String(e) } }

async function setup() {
    const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR", plan: "PRO" })
    actAs(user)
    const main = await prisma.warehouse.create({ data: { tenantId: tenant.id, name: "Main", code: "MAIN", isDefault: true } })
    const shop = await prisma.warehouse.create({ data: { tenantId: tenant.id, name: "Shop", code: "SHOP" } })
    return { tenant, main, shop }
}

const stockOf = async (productId: string) => {
    const [p, ws] = await Promise.all([
        prisma.product.findUniqueOrThrow({ where: { id: productId }, select: { stockQty: true } }),
        prisma.warehouseStock.findMany({ where: { productId }, select: { warehouseId: true, quantity: true } }),
    ])
    return { total: Number(p.stockQty), byWarehouse: Object.fromEntries(ws.map((w) => [w.warehouseId, Number(w.quantity)])) }
}

describe("serial items", () => {
    it("a new item with serial numbers: stock in by serial, write off, maintenance, move, back in stock; stock always the count", async () => {
        const { main, shop } = await setup()
        const { id, error } = await createProduct({ type: "PRODUCT", name: "ThinkPad E14 Gen 5", model_no: "TP-E14-G5", unit_price: 60000, stock_qty: 9, tracks_serials: true })
        expect(error).toBeNull()
        expect((await stockOf(id!)).total).toBe(0) // starts empty, whatever the form said

        unwrap(await addItemSerials(id!, { warehouseId: main.id, serials: "PF1\nPF2, PF3\nPF4", reason: "Purchase" }))
        expect(await stockOf(id!)).toEqual({ total: 4, byWarehouse: { [main.id]: 4 } })

        // The same serial again (any case), or a repeat in the list, is refused and nothing changes
        expect(failure(await addItemSerials(id!, { warehouseId: main.id, serials: "pf2" }))).toMatch(/already in use/)
        expect(failure(await addItemSerials(id!, { warehouseId: main.id, serials: "X1\nx1" }))).toMatch(/twice/)
        expect((await stockOf(id!)).total).toBe(4)

        const serials = unwrap({ success: true, data: await getItemSerials(id!) } as never) as Awaited<ReturnType<typeof getItemSerials>>
        const idOf = (s: string) => serials!.serials.find((x) => x.serialNumber === s)!.id

        unwrap(await writeOffSerials(id!, [idOf("PF1")], "Damaged"))
        unwrap(await setSerialsMaintenance(id!, [idOf("PF2")], true))
        unwrap(await transferSerials(id!, [idOf("PF3")], shop.id))
        // Maintenance units are still ours: 3 in stock (PF2 in maintenance, PF3 moved, PF4)
        expect(await stockOf(id!)).toEqual({ total: 3, byWarehouse: { [main.id]: 2, [shop.id]: 1 } })

        // A written-off unit can't go to maintenance or move; it can come back into stock
        expect(failure(await setSerialsMaintenance(id!, [idOf("PF1")], true))).toMatch(/written off/)
        unwrap(await restoreSerials(id!, [idOf("PF1")], shop.id))
        expect(await stockOf(id!)).toEqual({ total: 4, byWarehouse: { [main.id]: 2, [shop.id]: 2 } })

        // Every change left a movement naming the serials
        const moves = await prisma.stockMovement.findMany({ where: { productId: id! }, orderBy: { createdAt: "asc" } })
        expect(moves.map((m) => m.type)).toEqual(["IN", "DAMAGE", "TRANSFER", "TRANSFER", "IN"])
        expect(moves[1].reason).toMatch(/Written off \(Damaged\): PF1/)

        // Quantity adjustments and edits can't change a serial item's stock
        expect(failure(await adjustStock({ productId: id!, warehouseId: main.id, type: "IN", quantity: 5 }))).toMatch(/tracks serial numbers/)
        expect((await updateProduct({ id: id!, type: "PRODUCT", name: "ThinkPad E14 Gen 5", unit_price: 61000, stock_qty: 50 })).error).toBeNull()
        expect((await stockOf(id!)).total).toBe(4)

        // A serial with history can't be removed; one entered by mistake can
        unwrap(await addItemSerials(id!, { warehouseId: main.id, serials: "TYPO" }))
        expect(failure(await deleteItemSerial(id!, idOf("PF2")))).toMatch(/history/)
        const typo = (await getItemSerials(id!))!.serials.find((s) => s.serialNumber === "TYPO")!.id
        unwrap(await deleteItemSerial(id!, typo))
        expect((await stockOf(id!)).total).toBe(4)
        expect(failure(await stopSerialTracking(id!))).toMatch(/stays on/)
    })

    it("switching on for an item with stock needs a serial for every unit, per warehouse", async () => {
        const { tenant, main, shop } = await setup()
        const p = await prisma.product.create({ data: { tenantId: tenant.id, name: "Monitor 24", stockQty: 3, serialNo: "OLD-1" } })
        await prisma.warehouseStock.create({ data: { tenantId: tenant.id, warehouseId: main.id, productId: p.id, quantity: 2 } })
        // 1 unit isn't in any warehouse

        expect(failure(await startSerialTracking(p.id, [{ warehouseId: main.id, serials: "M1\nM2" }]))).toMatch(/enter 3 serial numbers \(2 entered\)/)
        expect(failure(await startSerialTracking(p.id, [{ warehouseId: main.id, serials: "M1" }, { warehouseId: shop.id, serials: "M2\nM3" }]))).toMatch(/at least that many/)
        unwrap(await startSerialTracking(p.id, [{ warehouseId: main.id, serials: "M1\nM2" }, { warehouseId: shop.id, serials: "OLD-1" }]))

        expect(await stockOf(p.id)).toEqual({ total: 3, byWarehouse: { [main.id]: 2, [shop.id]: 1 } })
        const item = await prisma.product.findUniqueOrThrow({ where: { id: p.id } })
        expect(item).toMatchObject({ tracksSerials: true, serialNo: null })
        // Only the unit that had no warehouse moved (into Shop)
        expect(await prisma.stockMovement.count({ where: { productId: p.id } })).toBe(1)
    })

    it("a serial belongs to one item in the business, and services never track serials", async () => {
        const { tenant, main } = await setup()
        const a = await createProduct({ type: "PRODUCT", name: "Laptop A", unit_price: 1, tracks_serials: true })
        const b = await createProduct({ type: "PRODUCT", name: "Laptop B", unit_price: 1, tracks_serials: true })
        unwrap(await addItemSerials(a.id!, { warehouseId: main.id, serials: "SAME-1" }))
        expect(failure(await addItemSerials(b.id!, { warehouseId: main.id, serials: "same-1" }))).toMatch(/already in use/)
        // …nor one a rental unit already has
        await prisma.rentalAsset.create({ data: { tenantId: tenant.id, assetCode: "AST-1", name: "Unit", category: "Laptops", serialNumber: "RU-9", dailyRate: 1 } })
        expect(failure(await addItemSerials(b.id!, { warehouseId: main.id, serials: "RU-9" }))).toMatch(/already in use/)

        const svc = await createProduct({ type: "SERVICE", name: "Setup", unit_price: 1, tracks_serials: true })
        expect((await prisma.product.findUniqueOrThrow({ where: { id: svc.id! } })).tracksSerials).toBe(false)
        expect(failure(await startSerialTracking(svc.id!, []))).toMatch(/Only goods/)
    })

    it("a service can start being kept in stock (it becomes goods with 0 in stock)", async () => {
        const { tenant, main } = await setup()
        const svc = await prisma.product.create({ data: { tenantId: tenant.id, name: "Toner refill", type: "SERVICE" } })
        unwrap(await keepStockOf(svc.id))
        expect(await prisma.product.findUniqueOrThrow({ where: { id: svc.id } })).toMatchObject({ type: "PRODUCT" })
        unwrap(await adjustStock({ productId: svc.id, warehouseId: main.id, type: "IN", quantity: 4 }))
        expect((await stockOf(svc.id)).total).toBe(4)
        expect(failure(await keepStockOf(svc.id))).toMatch(/already kept in stock/)
    })

    it("quantity items: a counted quantity of 0 empties the warehouse", async () => {
        const { tenant, main } = await setup()
        const p = await prisma.product.create({ data: { tenantId: tenant.id, name: "Cable", stockQty: 5 } })
        await prisma.warehouseStock.create({ data: { tenantId: tenant.id, warehouseId: main.id, productId: p.id, quantity: 5 } })
        unwrap(await adjustStock({ productId: p.id, warehouseId: main.id, type: "ADJUSTMENT", quantity: 0 }))
        expect(await stockOf(p.id)).toEqual({ total: 0, byWarehouse: { [main.id]: 0 } })
        expect(failure(await adjustStock({ productId: p.id, warehouseId: main.id, type: "IN", quantity: 0 }))).toMatch(/greater than 0/)
    })

    it("an invoice sells chosen serials, picks the rest from stock, prints them; cancel, delete and credit notes bring them back", async () => {
        const { tenant, main } = await setup()
        const customer = await createCustomer(tenant.id)
        const item = await createProduct({ type: "PRODUCT", name: "ThinkPad", unit_price: 1000, tracks_serials: true })
        unwrap(await addItemSerials(item.id!, { warehouseId: main.id, serials: "SN1\nSN2\nSN3\nSN4" }))
        expect((await getProductsForDocuments()).find((p) => p.id === item.id)?.tracksSerials).toBe(true)
        const status = async () => Object.fromEntries((await prisma.productSerial.findMany({ where: { productId: item.id! }, select: { serialNumber: true, status: true } })).map((s) => [s.serialNumber, s.status]))
        const blank = { hsn_sac: "", cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0 }
        const pay = (qty: number, serials: string[], over: Partial<CreateInvoicePayload> = {}): CreateInvoicePayload => ({
            invoice_number: `INV-S-${Math.random().toString(36).slice(2, 7)}`, customer_name: "Buyer", customer_email: "", invoice_date: "2026-12-10", valid_until: "", reference: "", status: "SENT",
            discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "", supplier_state: "", place_of_supply: "Maharashtra",
            supply_type: "intra", contact_id: customer.id,
            line_items: [{ ...blank, product_id: item.id!, product_name: "ThinkPad", description: "", qty, unit_price: 1000, tax_percent: 18, serial_numbers: serials }],
            ...over,
        })

        // A draft moves nothing
        const draft = await createInvoice(pay(2, ["sn3"], { status: "DRAFT" }))
        expect(draft.error).toBeNull()
        expect((await stockOf(item.id!)).total).toBe(4)

        // Issued: SN3 as typed (any case) plus SN1 picked from stock, saved on the line and printed
        const inv = await createInvoice(pay(2, ["sn3"]))
        expect(inv.error).toBeNull()
        expect(await status()).toEqual({ SN1: "SOLD", SN2: "AVAILABLE", SN3: "SOLD", SN4: "AVAILABLE" })
        expect(await stockOf(item.id!)).toEqual({ total: 2, byWarehouse: { [main.id]: 2 } })
        const view = await getInvoiceById(inv.id!)
        expect(view?.invoice_line_items?.[0]).toMatchObject({ serial_numbers: ["SN3", "SN1"], description: "S/N: SN1, SN3" })

        // A unit already sold, too many serials, or more than in stock is refused and nothing changes
        expect((await createInvoice(pay(1, ["SN3"]))).error).toMatch(/SN3 is sold/)
        expect((await createInvoice(pay(1, ["SN2", "SN4"]))).error).toMatch(/2 serial numbers for a quantity of 1/)
        expect((await createInvoice(pay(3, []))).error).toMatch(/3 needed, 2 in stock/)
        expect((await createInvoice(pay(1, ["NOPE"]))).error).toMatch(/NOPE isn't recorded/)
        expect((await stockOf(item.id!)).total).toBe(2)

        // Editing to other units swaps them; cancelling brings all back; issuing again sells them again
        const number = view!.invoice_number
        await updateInvoice({ ...pay(2, ["SN2", "SN3"]), invoice_number: number, id: inv.id! } as never)
        expect(await status()).toEqual({ SN1: "AVAILABLE", SN2: "SOLD", SN3: "SOLD", SN4: "AVAILABLE" })
        await updateInvoice({ ...pay(2, ["SN2", "SN3"]), invoice_number: number, id: inv.id!, status: "CANCELLED" } as never)
        expect((await stockOf(item.id!)).total).toBe(4)
        await updateInvoice({ ...pay(2, ["SN2", "SN3"]), invoice_number: number, id: inv.id!, status: "SENT" } as never)
        expect((await stockOf(item.id!)).total).toBe(2)

        // A credit note restocking one unit brings one back as returned; voiding it sells it again
        const cn = await createCreditNote({ contactId: customer.id, invoiceId: inv.id!, reason: "GOODS_RETURN" as never, items: [{ productId: item.id!, description: "Return", quantity: 1, unitPrice: 1000, taxRate: 0, restockInventory: true, warehouseId: main.id }] })
        expect(cn.success).toBe(true)
        expect(await status()).toMatchObject({ SN2: "RETURNED", SN3: "SOLD" })
        expect((await stockOf(item.id!)).total).toBe(3)
        // Re-syncing the invoice (a payment, an edit) doesn't sell the returned unit again or pick another
        await updateInvoice({ ...pay(2, ["SN2", "SN3"]), invoice_number: number, id: inv.id! } as never)
        expect((await stockOf(item.id!)).total).toBe(3)
        expect((await voidCreditNote((cn as { data: { id: string } }).data.id)).success).toBe(true)
        expect(await status()).toMatchObject({ SN2: "SOLD", SN3: "SOLD" })
        expect((await stockOf(item.id!)).total).toBe(2)

        // Deleting the invoice brings its units back
        expect((await deleteInvoice(inv.id!)).error).toBeNull()
        expect(await status()).toEqual({ SN1: "AVAILABLE", SN2: "AVAILABLE", SN3: "AVAILABLE", SN4: "AVAILABLE" })
        expect((await stockOf(item.id!)).total).toBe(4)
    })

    it("rentals use the item's serials; the renting customer can buy a unit on rent, and cancelling puts it back on rent", async () => {
        const { tenant, main } = await setup()
        const renter = await createCustomer(tenant.id)
        const other = await createCustomer(tenant.id)
        const item = await createProduct({ type: "PRODUCT", name: "Laptop", unit_price: 50000, tracks_serials: true })
        unwrap(await addItemSerials(item.id!, { warehouseId: main.id, serials: "L1\nL2\nL3" }))
        const status = async () => Object.fromEntries((await prisma.productSerial.findMany({ where: { productId: item.id! }, select: { serialNumber: true, status: true } })).map((s) => [s.serialNumber, s.status]))
        const rental = (contactId: string, quantity: number, serials?: string[]) => ({
            contactId, invoiceDate: "2026-12-01", paymentTerms: "NET_15" as const, period: { kind: "MONTH" as const, from: "2026-12-01" },
            lines: [{ model: { productId: item.id! }, quantity, rate: 2000, serials }], issue: true,
        })

        // A serial not in the item's stock can't be rented; two units go out by serial
        await expect(saveRentalInvoice(tenant.id, rental(renter.id, 1, ["NEW-9"]))).rejects.toThrow(/isn't recorded for Laptop/)
        await saveRentalInvoice(tenant.id, rental(renter.id, 2))
        expect(await status()).toEqual({ L1: "ALLOCATED", L2: "ALLOCATED", L3: "AVAILABLE" })
        expect((await stockOf(item.id!)).total).toBe(1)
        await expect(saveRentalInvoice(tenant.id, rental(renter.id, 2))).rejects.toThrow()

        // L1 comes back
        const l1 = await prisma.rentalAsset.findFirstOrThrow({ where: { tenantId: tenant.id, serialNumber: "L1" } })
        await receiveRentalUnits(tenant.id, { returnDate: "2026-12-10", units: [{ assetId: l1.id, condition: "GOOD" }] })
        expect(await status()).toMatchObject({ L1: "AVAILABLE", L2: "ALLOCATED" })
        expect((await stockOf(item.id!)).total).toBe(2)

        // The renter buys L2 while it is on rent: another customer can't
        const blank = { hsn_sac: "", cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0 }
        const sale = (contactId: string, status: "SENT" | "CANCELLED" = "SENT"): CreateInvoicePayload => ({
            invoice_number: "INV-SALE-1", customer_name: "Buyer", customer_email: "", invoice_date: "2026-12-15", valid_until: "", reference: "", status,
            discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "", supplier_state: "", place_of_supply: "Maharashtra",
            supply_type: "intra", contact_id: contactId,
            line_items: [{ ...blank, product_id: item.id!, product_name: "Laptop", description: "", qty: 1, unit_price: 40000, tax_percent: 18, serial_numbers: ["L2"] }],
        })
        expect((await createInvoice(sale(other.id))).error).toMatch(/on rent with another customer/)
        const sold = await createInvoice(sale(renter.id))
        expect(sold.error).toBeNull()
        const l2 = await prisma.rentalAsset.findFirstOrThrow({ where: { tenantId: tenant.id, serialNumber: "L2" } })
        expect(await status()).toMatchObject({ L2: "SOLD" })
        expect(l2.status).toBe("RETIRED")
        expect(await prisma.rentalHire.findFirstOrThrow({ where: { assetId: l2.id } })).toMatchObject({ returnNotes: "Sold on INV-SALE-1" })
        expect((await stockOf(item.id!)).total).toBe(2) // it had already left stock when it went on rent

        // Cancelling the sale: back on rent with the customer
        await updateInvoice({ ...sale(renter.id, "CANCELLED"), id: sold.id! } as never)
        expect(await status()).toMatchObject({ L2: "ALLOCATED" })
        expect((await prisma.rentalAsset.findUniqueOrThrow({ where: { id: l2.id } })).status).toBe("RENTED")
        expect(await prisma.rentalHire.findFirstOrThrow({ where: { assetId: l2.id } })).toMatchObject({ returnedAt: null, returnNotes: null })
    })

    it("merging one item per serial into one item with serial numbers keeps rentals, invoices and history", async () => {
        const { tenant, main } = await setup()
        const customer = await createCustomer(tenant.id)
        const mk = async (serialNo: string, stock: number) => {
            const p = await prisma.product.create({ data: { tenantId: tenant.id, name: "ThinkPad E14", modelNo: "TP-E14", serialNo, stockQty: stock } })
            if (stock) await prisma.warehouseStock.create({ data: { tenantId: tenant.id, warehouseId: main.id, productId: p.id, quantity: stock } })
            return p
        }
        const a = await mk("PF1", 1), b = await mk("PF2", 0), c = await mk("PF3", 0)
        // PF2 is on rent (its unit), PF3 was sold on an invoice
        await prisma.rentalAsset.create({ data: { tenantId: tenant.id, assetCode: "AST-1", name: "ThinkPad", category: "Laptops", serialNumber: "PF2", dailyRate: 1, productId: b.id, status: "RENTED" } })
        const inv = await prisma.invoice.create({ data: { tenantId: tenant.id, contactId: customer.id, invoiceNumber: "INV-OLD-1", status: "SENT", billTo: {}, invoiceDate: new Date(), dueDate: new Date(), subtotal: 1, taxAmount: 0, total: 1, items: { create: [{ productId: c.id, description: "ThinkPad", quantity: 1, unitPrice: 1, lineTotal: 1 }] } } })
        await prisma.product.create({ data: { tenantId: tenant.id, name: "Other", modelNo: "SOLO", serialNo: "X1", stockQty: 1 } })

        const groups = await modelGroups(prisma, tenant.id)
        expect(groups.map((g) => [g.modelNo, g.items.length, g.problem])).toEqual([["TP-E14", 3, null]])
        const r = await prisma.$transaction((tx) => mergeModelGroup(tx, tenant.id, groups[0]))
        expect(r).toEqual({ keptId: a.id, stock: 1 })

        expect(await prisma.product.count({ where: { tenantId: tenant.id, modelNo: "TP-E14" } })).toBe(1)
        const serials = Object.fromEntries((await prisma.productSerial.findMany({ where: { productId: a.id } })).map((s) => [s.serialNumber, s.status]))
        expect(serials).toEqual({ PF1: "AVAILABLE", PF2: "ALLOCATED", PF3: "SOLD" })
        expect((await prisma.rentalAsset.findFirstOrThrow({ where: { assetCode: "AST-1", tenantId: tenant.id } })).productId).toBe(a.id)
        expect((await prisma.invoiceItem.findFirstOrThrow({ where: { invoiceId: inv.id } })).productId).toBe(a.id)
        expect(await stockOf(a.id)).toEqual({ total: 1, byWarehouse: { [main.id]: 1 } })
        expect(await modelGroups(prisma, tenant.id)).toEqual([])
    })
})
