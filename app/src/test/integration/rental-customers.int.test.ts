import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { getRentalCustomer, getRentalCustomers } from "@/app/actions/rental-invoices"
import { receiveRentalUnits, saveRentalInvoice } from "@/lib/rental-invoices"
import { actAs, createCustomer, createTestTenant } from "./helpers"

describe("rental customers", () => {
    it("lists who rents, with units on rent and what they owe; one customer shows units, invoices and returns", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR", plan: "PRO" })
        actAs(user)
        const renter = await createCustomer(tenant.id)
        const other = await createCustomer(tenant.id)
        const wh = await prisma.warehouse.create({ data: { tenantId: tenant.id, name: "Main", code: "MAIN", isDefault: true } })
        for (let i = 0; i < 3; i++) {
            const p = await prisma.product.create({ data: { tenantId: tenant.id, name: "Laptop", modelNo: "LT", serialNo: `S${i}`, stockQty: 1 } })
            await prisma.warehouseStock.create({ data: { tenantId: tenant.id, warehouseId: wh.id, productId: p.id, quantity: 1 } })
        }
        const inv = await saveRentalInvoice(tenant.id, { contactId: renter.id, invoiceDate: "2026-12-01", paymentTerms: "NET_15", period: { kind: "MONTH", from: "2026-12-01" }, lines: [{ model: { modelNo: "LT" }, quantity: 2, rate: 1000 }], issue: true })
        const first = await prisma.rentalAsset.findFirstOrThrow({ where: { tenantId: tenant.id, serialNumber: "S0" } })
        await receiveRentalUnits(tenant.id, { returnDate: "2026-12-10", units: [{ assetId: first.id, condition: "GOOD" }] })

        const list = await getRentalCustomers()
        expect(list).toHaveLength(1) // a customer with no rental invoice isn't listed
        const total = Number((await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } })).total)
        expect(list[0]).toMatchObject({ contactId: renter.id, unitsOnRent: 1, openInvoices: 1, due: [{ currency: "INR", amount: total }] })

        const c = await getRentalCustomer(renter.id)
        expect(c?.onRent.map((u) => u.serialNumber)).toEqual(["S1"])
        expect(c?.invoices.map((i) => [i.number, i.balance])).toEqual([[inv.invoiceNumber, total]])
        expect(c?.returned.map((h) => h.label)).toEqual(["S/N S0"])
        expect(await getRentalCustomer(other.id)).toBeNull()
        expect(await getRentalCustomer("not-an-id")).toBeNull()

        // Another business can't open this customer
        const { user: stranger } = await createTestTenant({ country: "IN", currency: "INR", plan: "PRO" })
        actAs(stranger)
        expect(await getRentalCustomer(renter.id)).toBeNull()
    })
})
