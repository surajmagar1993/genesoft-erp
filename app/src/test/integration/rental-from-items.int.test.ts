import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { createRentalAgreement, createRentalAsset, getRentalOverview, processRentalReturn, updateRentalAgreementStatus } from "@/app/actions/rental"
import { unwrap } from "@/lib/action-result"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const unwrapError = (r: unknown) => { try { unwrap(r as never); return "" } catch (e) { return e instanceof Error ? e.message : String(e) } }

describe("rentals from inventory items", () => {
    it("an agreement can rent an inventory item: an available asset made from it is reused, else one is created; other businesses' items are refused", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const laptop = await prisma.product.create({ data: { tenantId: tenant.id, name: "Laptop i5", category: "Laptops", description: "16 GB", stockQty: 2 } })

        // Listed for the pickers; services are not
        await prisma.product.create({ data: { tenantId: tenant.id, name: "Setup", type: "SERVICE" } })
        expect((await getRentalOverview()).availableProducts.map((p) => p.name)).toEqual(["Laptop i5"])

        // A registered asset made from the item keeps the link
        const made = unwrap(await createRentalAsset({ name: "Laptop i5", category: "Laptops", dailyRate: 300, productId: laptop.id }))
        expect(made).toMatchObject({ productId: laptop.id })

        const dates = { contactId: customer.id, startDate: "2026-12-01", endDate: "2026-12-04" }
        // First agreement reuses that available asset
        unwrap(await createRentalAgreement({ ...dates, items: [{ productId: laptop.id, quantity: 1, rate: 350 }] }))
        expect((await prisma.rentalAsset.findUniqueOrThrow({ where: { id: made.id } })).status).toBe("RENTED")

        // Second: none available, so a new asset is made from the item at the typed rate
        const second = unwrap(await createRentalAgreement({ ...dates, items: [{ productId: laptop.id, quantity: 1, rate: 400 }] }))
        const assets = await prisma.rentalAsset.findMany({ where: { tenantId: tenant.id, productId: laptop.id }, orderBy: { assetCode: "asc" } })
        expect(assets).toHaveLength(2)
        expect(assets[1]).toMatchObject({ name: "Laptop i5", category: "Laptops", status: "RENTED", description: "16 GB" })
        expect(Number(assets[1].dailyRate)).toBe(400)
        expect(Number(second.totalRentalAmount)).toBe(1200)

        // Both units in stock are now rental assets and rented: no third one is made
        expect(unwrapError(await createRentalAgreement({ ...dates, items: [{ productId: laptop.id, quantity: 1, rate: 400 }] }))).toMatch(/No free units of Laptop i5/)
        // One item line is one unit
        expect(unwrapError(await createRentalAgreement({ ...dates, items: [{ productId: laptop.id, quantity: 3, rate: 400 }] }))).toMatch(/own line/)
        // Services can't become rental assets
        const setup = await prisma.product.findFirstOrThrow({ where: { tenantId: tenant.id, name: "Setup" } })
        expect(unwrapError(await createRentalAsset({ name: "Setup", category: "X", dailyRate: 1, productId: setup.id }))).toMatch(/not a service/)

        // A line needs a rate for an item, and exactly one of asset or item
        expect(unwrapError(await createRentalAgreement({ ...dates, items: [{ productId: laptop.id, quantity: 1 }] }))).toMatch(/daily rate/)
        expect(unwrapError(await createRentalAgreement({ ...dates, items: [{ quantity: 1 }] }))).toMatch(/rental asset or an inventory item/)

        // Another business's item is refused
        const other = await createTestTenant({ country: "IN", currency: "INR" })
        const foreign = await prisma.product.create({ data: { tenantId: other.tenant.id, name: "Theirs" } })
        actAs(user)
        expect(unwrapError(await createRentalAgreement({ ...dates, items: [{ productId: foreign.id, quantity: 1, rate: 10 }] }))).toMatch(/./)
        expect(unwrapError(await createRentalAsset({ name: "X", category: "Y", dailyRate: 1, productId: foreign.id }))).toMatch(/./)
    })

    it("a unit out on rent leaves stock and comes back on return or cancel, once", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const wh = await prisma.warehouse.create({ data: { tenantId: tenant.id, name: "Main", code: "MAIN", isDefault: true } })
        const drill = await prisma.product.create({ data: { tenantId: tenant.id, name: "Drill", stockQty: 3 } })
        await prisma.warehouseStock.create({ data: { tenantId: tenant.id, warehouseId: wh.id, productId: drill.id, quantity: 3 } })
        const stock = async () => {
            const p = await prisma.product.findUniqueOrThrow({ where: { id: drill.id } })
            const w = await prisma.warehouseStock.findFirstOrThrow({ where: { warehouseId: wh.id, productId: drill.id } })
            return [Number(p.stockQty), Number(w.quantity)]
        }
        const dates = { contactId: customer.id, startDate: "2026-12-01", endDate: "2026-12-04" }
        const line = { productId: drill.id, quantity: 1, rate: 100 }

        const a = unwrap(await createRentalAgreement({ ...dates, items: [line, line] }))
        expect(await stock()).toEqual([1, 1])
        const b = unwrap(await createRentalAgreement({ ...dates, items: [line] }))
        expect(await stock()).toEqual([0, 0])
        // All three units are out: no fourth asset
        expect(unwrapError(await createRentalAgreement({ ...dates, items: [line] }))).toMatch(/No free units of Drill: 0 in stock/)

        // A return puts its unit back, even damaged (the business still has it); a second return is refused
        const [first, second] = await prisma.rentalAgreementItem.findMany({ where: { agreementId: a.id } })
        unwrap(await processRentalReturn({ agreementId: a.id, assetId: first.assetId, returnDate: "2026-12-04", condition: "DAMAGED" as never }))
        expect(await stock()).toEqual([1, 1])
        expect(unwrapError(await processRentalReturn({ agreementId: a.id, assetId: first.assetId, returnDate: "2026-12-04", condition: "GOOD" as never }))).toMatch(/already been returned/)

        // Cancelling puts back only what is still out
        unwrap(await updateRentalAgreementStatus(a.id, "CANCELLED" as never))
        expect(await stock()).toEqual([2, 2])
        expect((await prisma.rentalAsset.findUniqueOrThrow({ where: { id: first.assetId } })).status).toBe("MAINTENANCE")
        expect((await prisma.rentalAsset.findUniqueOrThrow({ where: { id: second.assetId } })).status).toBe("AVAILABLE")
        expect(unwrapError(await updateRentalAgreementStatus(a.id, "CANCELLED" as never))).toMatch(/already cancelled/)

        unwrap(await updateRentalAgreementStatus(b.id, "CANCELLED" as never))
        expect(await stock()).toEqual([3, 3])
        const moves = await prisma.stockMovement.findMany({ where: { tenantId: tenant.id, productId: drill.id } })
        expect(moves.filter((m) => m.type === "OUT")).toHaveLength(3)
        expect(moves.filter((m) => m.type === "IN")).toHaveLength(3)
        expect(moves.every((m) => m.referenceNo?.startsWith("RNT-") && /^Rental (out|return) AST-/.test(m.reason ?? ""))).toBe(true)
    })
})
