import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { billRentalNextPeriod, cancelRentalInvoiceById, createRentalInvoice, getRentalHireViews, getRentalInvoiceFormData, getRentalInvoiceUnits, getUnitsOnRent, previewRentalInvoiceUnits, receiveUnitsBack } from "@/app/actions/rental-invoices"
import { billNextPeriod, cancelRentalInvoice, issueRentalInvoice, receiveRentalUnits, saveRentalInvoice } from "@/lib/rental-invoices"
import { createRentalAsset, createRentalUnitsBulk, deleteRentalAsset, getBulkUnitItems, updateRentalAsset } from "@/app/actions/rental"
import { unwrap } from "@/lib/action-result"
import { deleteInvoice, markInvoicesSent, updateInvoice } from "@/app/actions/sales/invoices"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const unwrapError = (r: unknown) => { try { unwrap(r as never); return "" } catch (e) { return e instanceof Error ? e.message : String(e) } }
const err = async (p: Promise<unknown>) => { try { await p; return "" } catch (e) { return e instanceof Error ? e.message : String(e) } }

async function setup(country = "IN", currency = "INR") {
    const { tenant, user } = await createTestTenant({ country, currency, plan: "PRO" })
    actAs(user)
    const customer = await createCustomer(tenant.id)
    const wh = await prisma.warehouse.create({ data: { tenantId: tenant.id, name: "Main", code: "MAIN", isDefault: true } })
    // 20 laptops of one model, each its own item with its own serial number (owner decision 3)
    for (let i = 0; i < 20; i++) {
        const p = await prisma.product.create({ data: { tenantId: tenant.id, name: "Laptop i5 16 GB", modelNo: "LT-5", serialNo: `SN${1000 + i}`, stockQty: 1 } })
        await prisma.warehouseStock.create({ data: { tenantId: tenant.id, warehouseId: wh.id, productId: p.id, quantity: 1 } })
    }
    return { tenant, customer, wh }
}

const base = (contactId: string) => ({
    contactId,
    invoiceDate: "2026-12-01",
    paymentTerms: "NET_15" as const,
    period: { kind: "MONTH" as const, from: "2026-12-01" },
    lines: [{ model: { modelNo: "lt-5" }, quantity: 20, rate: 1500 }],
    issue: true,
})

describe("rental invoices", () => {
    it("20 units of one model: serials picked from inventory, listed in the description, units out of stock, statement and journal", async () => {
        const { tenant, customer } = await setup()
        const inv = await saveRentalInvoice(tenant.id, base(customer.id))
        expect(inv.invoiceNumber).toMatch(/^RNT-\d{4}-\d{2}-0001$/)

        const saved = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id }, include: { items: { include: { units: true } } } })
        expect(saved).toMatchObject({ kind: "RENTAL", status: "SENT", rentalPeriod: "MONTH" })
        expect(saved.rentalTo!.toISOString().slice(0, 10)).toBe("2026-12-31")
        expect(saved.dueDate.toISOString().slice(0, 10)).toBe("2026-12-16")
        expect(saved.items).toHaveLength(1)
        expect(saved.items[0].description).toBe("Laptop i5 16 GB\nRental 1 Dec 2026 – 31 Dec 2026\nS/N: SN1000–SN1019 (20)")
        expect(saved.items[0].hsnSacCode).toBe("9973")
        expect(saved.items[0].productId).toBeNull()
        expect(saved.items[0].units).toHaveLength(20)
        expect(Number(saved.subtotal)).toBe(30000)
        expect(Number(saved.total)).toBe(35400) // 18% GST

        // Every unit is out: rented, a hire each, its item out of stock
        expect(await prisma.rentalAsset.count({ where: { tenantId: tenant.id, status: "RENTED" } })).toBe(20)
        expect(await prisma.rentalHire.count({ where: { tenantId: tenant.id, returnedAt: null } })).toBe(20)
        expect(Number((await prisma.product.aggregate({ where: { tenantId: tenant.id }, _sum: { stockQty: true } }))._sum.stockQty)).toBe(0)
        // Customer statement and a balanced journal
        expect(Number((await prisma.contact.findUniqueOrThrow({ where: { id: customer.id } })).balance)).toBe(35400)
        const lines = await prisma.journalEntryLine.findMany({ where: { journalEntry: { tenantId: tenant.id, sourceId: inv.id, status: "POSTED" } } })
        expect(lines.reduce((s, l) => s + Number(l.debit) - Number(l.credit), 0)).toBeCloseTo(0, 2)
        expect(lines.reduce((s, l) => s + Number(l.debit), 0)).toBe(35400)

        // Nothing left to rent: a second invoice is refused and nothing is saved
        expect(await err(saveRentalInvoice(tenant.id, { ...base(customer.id), lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 1500 }] }))).toMatch(/Only 0 free units/)
        expect(await prisma.invoice.count({ where: { tenantId: tenant.id } })).toBe(1)
    })

    it("a unit can't go out twice: two drafts with the same unit, the second issue is refused and changes nothing", async () => {
        const { tenant, customer } = await setup()
        const one = { ...base(customer.id), issue: false, lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 1500, serials: ["SN1005"] }] }
        const a = await saveRentalInvoice(tenant.id, one)
        const b = await saveRentalInvoice(tenant.id, one)
        expect(b.invoiceNumber).toMatch(/^RNT-\d{4}-\d{2}-0002$/)
        await issueRentalInvoice(tenant.id, a.id)
        expect(await err(issueRentalInvoice(tenant.id, b.id))).toMatch(/SN1005 is already out on rent/)
        expect((await prisma.invoice.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("DRAFT")
        expect(Number((await prisma.contact.findUniqueOrThrow({ where: { id: customer.id } })).balance)).toBe(1770)
        expect(await err(issueRentalInvoice(tenant.id, a.id))).toMatch(/already been issued/)
        // A serial nobody has, and the same unit twice
        expect(await err(saveRentalInvoice(tenant.id, { ...one, lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 1, serials: ["NOPE"] }] }))).toMatch(/NOPE isn't recorded anywhere, and no unit of this item without a serial is free/)
        expect(await err(saveRentalInvoice(tenant.id, { ...one, lines: [{ model: { modelNo: "LT-5" }, quantity: 2, rate: 1, serials: ["SN1001", "sn1001"] }] }))).toMatch(/twice/)
    })

    it("partial return, then the next period bills only the units still out; damage goes on a charges invoice at 18% with SAC 9973", async () => {
        const { tenant, customer } = await setup()
        const inv = await saveRentalInvoice(tenant.id, { ...base(customer.id), lines: [{ model: { modelNo: "LT-5" }, description: "Core i5, 16 GB RAM", quantity: 3, rate: 1500 }] })
        const units = await prisma.rentalAsset.findMany({ where: { tenantId: tenant.id, status: "RENTED" }, orderBy: { serialNumber: "asc" } })
        expect(units.map((u) => u.serialNumber)).toEqual(["SN1000", "SN1001", "SN1002"])

        // A unit can't come back before it went out, nor on a day that doesn't exist
        expect(await err(receiveRentalUnits(tenant.id, { returnDate: "2026-11-30", units: [{ assetId: units[0].id, condition: "GOOD" }] }))).toMatch(/SN1000 went out on 2026-12-01/)
        expect(await err(receiveRentalUnits(tenant.id, { returnDate: "2026-12-32", units: [{ assetId: units[0].id, condition: "GOOD" }] }))).toMatch(/Choose the return date/)
        // A unit out on rent can't be made free (or retired) by editing its status
        expect(unwrapError(await updateRentalAsset(units[0].id, { status: "AVAILABLE" }))).toMatch(/through its rental/)
        const back = await receiveRentalUnits(tenant.id, { returnDate: "2026-12-20", units: [{ assetId: units[0].id, condition: "DAMAGED", damageFee: 1000, notes: "Cracked screen" }] })
        expect(back.returned).toBe(1)
        const charges = await prisma.invoice.findUniqueOrThrow({ where: { id: back.chargesInvoiceId! }, include: { items: true } })
        expect(charges).toMatchObject({ kind: "RENTAL_CHARGES", status: "SENT", invoiceNumber: expect.stringMatching(/^RNT-\d{4}-\d{2}-0002$/) })
        expect(charges.items[0]).toMatchObject({ description: "Damage charge: Laptop i5 16 GB (S/N SN1000). Cracked screen", hsnSacCode: "9973" })
        expect(Number(charges.total)).toBe(1180)
        expect(await prisma.rentalAsset.findUniqueOrThrow({ where: { id: units[0].id } })).toMatchObject({ status: "MAINTENANCE", condition: "DAMAGED" })
        expect(Number((await prisma.product.findFirstOrThrow({ where: { tenantId: tenant.id, serialNo: "SN1000" } })).stockQty)).toBe(1)
        expect(await err(receiveRentalUnits(tenant.id, { returnDate: "2026-12-20", units: [{ assetId: units[0].id, condition: "GOOD" }] }))).toMatch(/isn't out on rent/)

        const next = await billNextPeriod(tenant.id, inv.id, "2027-01-01")
        const n = await prisma.invoice.findUniqueOrThrow({ where: { id: next.id }, include: { items: { include: { units: true } } } })
        expect(n).toMatchObject({ status: "DRAFT", rentalPrevInvoiceId: inv.id })
        expect(n.rentalFrom!.toISOString().slice(0, 10)).toBe("2027-01-01")
        expect(n.rentalTo!.toISOString().slice(0, 10)).toBe("2027-01-31")
        // The line's own description carries over to the next period
        expect(n.items[0].description).toBe("Laptop i5 16 GB\nCore i5, 16 GB RAM\nRental 1 Jan 2027 – 31 Jan 2027\nS/N: SN1001, SN1002 (2)")
        expect(Number(n.items[0].quantity)).toBe(2)
        expect(Number(n.items[0].unitPrice)).toBe(1500)
        expect(await err(billNextPeriod(tenant.id, inv.id))).toMatch(/already been billed/)

        // Issuing it doesn't move stock again; the hires are paid to the end of January
        await issueRentalInvoice(tenant.id, next.id)
        expect(await prisma.stockMovement.count({ where: { tenantId: tenant.id, reason: { startsWith: "Rental out" } } })).toBe(3)
        const hires = await prisma.rentalHire.findMany({ where: { tenantId: tenant.id, returnedAt: null } })
        expect(hires.map((h) => h.paidUntil.toISOString().slice(0, 10))).toEqual(["2027-01-31", "2027-01-31"])
    })

    it.each([
        ["IN", "INR", 18, "9973"], ["AE", "AED", 5, null], ["SA", "SAR", 15, null], ["GB", "GBP", 20, null], ["US", "USD", 7.25, null], ["AU", "AUD", 10, null],
    ])("in %s: the rental is taxed at the business's rate, SAC only in India, custom period priced per day", async (country, currency, rate, sac) => {
        const { tenant, customer } = await setup(country as string, currency as string)
        const inv = await saveRentalInvoice(tenant.id, {
            ...base(customer.id),
            period: { kind: "CUSTOM", from: "2026-12-01", to: "2026-12-10" },
            lines: [{ model: { modelNo: "LT-5" }, quantity: 2, rate: 100 }],
        })
        const saved = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id }, include: { items: true } })
        expect(saved.items[0].hsnSacCode).toBe(sac)
        expect(saved.items[0].description).toContain("(10 days at 100.00 a day)")
        expect(Number(saved.subtotal)).toBe(2000)
        expect(Number(saved.total)).toBe(Math.round(2000 * (1 + (rate as number) / 100) * 100) / 100)
        expect(saved.currencyCode).toBe(currency)
    })

    it("another business's customer or unit is refused", async () => {
        const { tenant, customer } = await setup()
        const other = await setup()
        expect(await err(saveRentalInvoice(other.tenant.id, base(customer.id)))).toMatch(/Customer not found/)
        await saveRentalInvoice(tenant.id, { ...base(customer.id), lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 1 }] })
        const mine = await prisma.rentalAsset.findFirstOrThrow({ where: { tenantId: tenant.id } })
        expect(await err(saveRentalInvoice(other.tenant.id, { ...base(other.customer.id), lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 1, assetIds: [mine.id] }] }))).toMatch(/chosen unit wasn't found/)
        expect(await err(receiveRentalUnits(other.tenant.id, { returnDate: "2026-12-05", units: [{ assetId: mine.id, condition: "GOOD" }] }))).toMatch(/isn't out on rent/)
    })

    it("the invoice screens leave rental invoices to Rentals: Mark as sent issues a rental draft with its units, edit and delete of an issued one are refused, a draft deletes cleanly", async () => {
        const { tenant, customer } = await setup()
        const one = { ...base(customer.id), issue: false, lines: [{ model: { modelNo: "LT-5" }, quantity: 2, rate: 1500 }] }
        const a = await saveRentalInvoice(tenant.id, one)
        expect(await markInvoicesSent([a.id])).toMatchObject({ success: true, data: { done: 1 } })
        expect(await prisma.rentalAsset.count({ where: { tenantId: tenant.id, status: "RENTED" } })).toBe(2)
        expect((await updateInvoice({ id: a.id } as never)).error).toMatch(/changed in Rentals/)
        expect((await deleteInvoice(a.id)).error).toMatch(/Cancel it in Rentals/)

        const draft = await saveRentalInvoice(tenant.id, one)
        expect((await deleteInvoice(draft.id)).error).toBeNull()
        expect(await prisma.invoiceLineUnit.count({ where: { tenantId: tenant.id } })).toBe(2)
    })

    it("a period is billed once: a second next-period draft can't be issued; a custom period keeps its per-day rate", async () => {
        const { tenant, customer } = await setup()
        const inv = await saveRentalInvoice(tenant.id, { ...base(customer.id), period: { kind: "CUSTOM", from: "2026-12-01", to: "2026-12-07" }, lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 142.86 }] })
        const next = await billNextPeriod(tenant.id, inv.id, "2026-12-08")
        const n = await prisma.invoice.findUniqueOrThrow({ where: { id: next.id }, include: { items: true } })
        expect(n.items[0].description).toContain("Rental 8 Dec 2026 – 14 Dec 2026 (7 days at 142.86 a day)")
        expect(Number(n.items[0].unitPrice)).toBe(1000.02)
        // A second draft for the same period (made directly) can't be issued once the first is
        const unit = await prisma.rentalAsset.findFirstOrThrow({ where: { tenantId: tenant.id, status: "RENTED" } })
        const dup = await saveRentalInvoice(tenant.id, { ...base(customer.id), issue: false, prevInvoiceId: inv.id, period: { kind: "CUSTOM", from: "2026-12-08", to: "2026-12-14" }, lines: [{ model: { assetName: "x" }, quantity: 1, rate: 1, assetIds: [unit.id] }] })
        await issueRentalInvoice(tenant.id, next.id)
        expect(await err(issueRentalInvoice(tenant.id, dup.id))).toMatch(/billed for it already/)
        expect(Number((await prisma.contact.findUniqueOrThrow({ where: { id: customer.id } })).balance)).toBe(2360.04) // each invoice rounds its own tax: 2 × 1180.02
        // prevInvoiceId must be this customer's issued rental
        const other = await createCustomer(tenant.id, "Someone else")
        expect(await err(saveRentalInvoice(tenant.id, { ...base(other.id), issue: false, prevInvoiceId: inv.id }))).toMatch(/continues wasn't found/)
        expect(await err(saveRentalInvoice(tenant.id, { ...base(customer.id), invoiceDate: "2026-12-7" }))).toMatch(/invoice date/)
    })

    it("cancel: an issued rental frees its units and puts them back in stock; a next period gives paid-until back; refused with payments or a later period", async () => {
        const { tenant, customer } = await setup()
        const inv = await saveRentalInvoice(tenant.id, { ...base(customer.id), lines: [{ model: { modelNo: "LT-5" }, quantity: 2, rate: 1500 }] })
        const next = await billNextPeriod(tenant.id, inv.id, "2027-01-01")
        await issueRentalInvoice(tenant.id, next.id)
        expect(await err(cancelRentalInvoice(tenant.id, inv.id))).toMatch(/next period's invoice first/)

        await cancelRentalInvoice(tenant.id, next.id)
        expect((await prisma.rentalHire.findMany({ where: { tenantId: tenant.id } })).map((h) => h.paidUntil.toISOString().slice(0, 10))).toEqual(["2026-12-31", "2026-12-31"])
        expect(Number((await prisma.contact.findUniqueOrThrow({ where: { id: customer.id } })).balance)).toBe(3540)
        expect(await prisma.journalEntry.count({ where: { tenantId: tenant.id, sourceId: next.id, status: "POSTED" } })).toBe(0)

        await prisma.payment.create({ data: { tenantId: tenant.id, invoiceId: inv.id, contactId: customer.id, amount: 100, type: "INBOUND", paymentDate: new Date("2026-12-02"), paymentMethod: "CASH", currencyCode: "INR" } })
        expect(await err(cancelRentalInvoice(tenant.id, inv.id))).toMatch(/payments/)
        await prisma.payment.deleteMany({ where: { invoiceId: inv.id } })

        await cancelRentalInvoice(tenant.id, inv.id)
        expect(await prisma.rentalAsset.count({ where: { tenantId: tenant.id, status: "AVAILABLE" } })).toBe(2)
        expect(await prisma.rentalHire.count({ where: { tenantId: tenant.id } })).toBe(0)
        expect(Number((await prisma.product.aggregate({ where: { tenantId: tenant.id }, _sum: { stockQty: true } }))._sum.stockQty)).toBe(20)
        expect(Number((await prisma.contact.findUniqueOrThrow({ where: { id: customer.id } })).balance)).toBe(0)
        expect(await err(cancelRentalInvoice(tenant.id, inv.id))).toMatch(/already cancelled/)
        // The units can go out again
        await saveRentalInvoice(tenant.id, { ...base(customer.id), lines: [{ model: { modelNo: "LT-5" }, quantity: 2, rate: 1500 }] })
    })

    it("units: a serial number is on one unit only; a unit on rental invoices is retired, not deleted", async () => {
        const { tenant, customer } = await setup()
        expect(unwrapError(await createRentalAsset({ name: "Laptop", category: "IT", dailyRate: 1, serialNumber: "x-1" }))).toBe("")
        expect(unwrapError(await createRentalAsset({ name: "Laptop", category: "IT", dailyRate: 1, serialNumber: " X-1 " }))).toMatch(/Serial number X-1 is already on AST-/)
        expect(unwrapError(await createRentalAsset({ name: "Laptop", category: "IT", dailyRate: 1, status: "RENTED" }))).toMatch(/can't start as Rented/)
        await saveRentalInvoice(tenant.id, { ...base(customer.id), issue: false, lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 1 }] })
        const used = await prisma.invoiceLineUnit.findFirstOrThrow({ where: { tenantId: tenant.id } })
        expect(unwrapError(await deleteRentalAsset(used.assetId))).toMatch(/Retired/)
        // A serial typed on line 2 is kept for line 2, even though line 1 picks units of the same model automatically (drafts hold no units, so SN1000 is free again)
        const two = await saveRentalInvoice(tenant.id, { ...base(customer.id), issue: false, lines: [{ model: { modelNo: "LT-5" }, quantity: 2, rate: 1 }, { model: { modelNo: "LT-5" }, quantity: 1, rate: 1, serials: ["SN1001"] }] })
        const lineUnits = await prisma.invoiceItem.findMany({ where: { invoiceId: two.id }, orderBy: { description: "asc" }, select: { units: { select: { serialNumber: true } } } })
        expect(lineUnits.flatMap((l) => l.units.map((u) => u.serialNumber)).sort()).toEqual(["SN1000", "SN1001", "SN1002"])
        expect(lineUnits.find((l) => l.units.length === 1)?.units[0].serialNumber).toBe("SN1001")
    })

    it("the form: free counts per model, item and unit name; the unit preview saves nothing; the action checks what the browser sends", async () => {
        const { tenant, customer } = await setup()
        const drill = await prisma.product.create({ data: { tenantId: tenant.id, name: "Drill", stockQty: 3 } })
        await prisma.rentalAsset.create({ data: { tenantId: tenant.id, assetCode: "AST-900", name: "Scaffold", category: "Site", dailyRate: 10 } })
        const form = unwrap(await getRentalInvoiceFormData())
        expect(form.nextNumber).toMatch(/^RNT-\d{4}-\d{2}-0001$/)
        expect(form.options.map((o) => [o.label, o.free])).toEqual([["Drill", 3], ["Laptop i5 16 GB", 20], ["Scaffold", 1]])
        expect(form.options.find((o) => o.label === "Laptop i5 16 GB")).toMatchObject({ key: "model:lt-5", model: { modelNo: "LT-5" }, detail: "LT-5" })

        const before = await prisma.rentalAsset.count({ where: { tenantId: tenant.id } })
        const preview = unwrap(await previewRentalInvoiceUnits([
            { model: { modelNo: "LT-5" }, quantity: 3, rate: 1, serials: ["SN1010"] },
            { model: { productId: drill.id }, quantity: 5, rate: 1 },
        ]))
        expect(preview[0].units.map((u) => u.serialNumber)).toEqual(["SN1010", "SN1000", "SN1001"])
        expect(preview[1]).toMatchObject({ name: "Drill", wanted: 5 })
        expect(preview[1].units).toHaveLength(3)
        expect(preview[1].units.every((u) => u.serialNumber === null && u.assetCode === null)).toBe(true)
        expect(await prisma.rentalAsset.count({ where: { tenantId: tenant.id } })).toBe(before)

        // Saved through the action; the period end and counts follow
        const saved = unwrap(await createRentalInvoice({ contactId: customer.id, invoiceDate: "2026-12-01", paymentTerms: "NET_15", period: { kind: "WEEK", from: "2026-12-01" }, lines: [{ model: { productId: drill.id }, quantity: 2, rate: 500, taxRate: 18 }], issue: true }))
        expect(saved.invoiceNumber).toMatch(/^RNT-\d{4}-\d{2}-0001$/)
        expect(unwrap(await getRentalInvoiceFormData()).options.find((o) => o.label === "Drill")!.free).toBe(1)

        // What the browser sends is checked
        const bad = (patch: Record<string, unknown>) => createRentalInvoice({ contactId: customer.id, invoiceDate: "2026-12-01", paymentTerms: "NET_15", period: { kind: "MONTH", from: "2026-12-01" }, lines: [{ model: { productId: drill.id }, quantity: 1, rate: 1 }], issue: false, ...patch } as never)
        expect(unwrapError(await bad({ contactId: "nope" }))).toMatch(/Choose a customer/)
        expect(unwrapError(await bad({ period: { kind: "YEAR", from: "2026-12-01" } }))).toMatch(/month, week or custom/)
        expect(unwrapError(await bad({ lines: [{ model: {}, quantity: 1, rate: 1 }] }))).toMatch(/what to rent/)
        expect(unwrapError(await bad({ lines: [{ model: { productId: drill.id }, quantity: 1.5, rate: 1 }] }))).toMatch(/whole number/)
        expect(unwrapError(await bad({ lines: [{ model: { productId: drill.id }, quantity: 1, rate: -1 }] }))).toMatch(/rate of 0 or more/)
        expect(unwrapError(await bad({ lines: [{ model: { productId: drill.id }, quantity: 600, rate: 1 }] }))).toMatch(/At most 500 units/)
        expect(unwrapError(await bad({ lines: [{ model: { productId: drill.id }, quantity: 1, rate: 1, serials: ["A", "B"] }] }))).toMatch(/More serial numbers than units/)
        expect(unwrapError(await bad({ lines: [{ model: { productId: crypto.randomUUID() }, quantity: 1, rate: 1 }] }))).toMatch(/Product not found/)

        // A scanned serial must be a free unit or an item in stock
        unwrap(await createRentalInvoice({ contactId: customer.id, invoiceDate: "2026-12-01", paymentTerms: "NET_15", period: { kind: "WEEK", from: "2026-12-01" }, lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 1, serials: ["sn1010"] }], issue: true }))
        expect(await prisma.rentalAsset.findFirst({ where: { tenantId: tenant.id, serialNumber: "SN1010" }, select: { status: true } })).toEqual({ status: "RENTED" })
        expect(unwrapError(await bad({ lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 1, serials: ["SN1010"] }] }))).toMatch(/SN1010 is out on rent/)
        expect(unwrapError(await bad({ lines: [{ model: { modelNo: "LT-5" }, quantity: 1, rate: 1, serials: ["NO-SUCH"] }] }))).toMatch(/isn't recorded anywhere/)
        // A serial of another item is refused; a new serial goes on a piece of stock that had none
        expect(unwrapError(await bad({ lines: [{ model: { productId: drill.id }, quantity: 1, rate: 1, serials: ["SN1011"] }] }))).toMatch(/SN1011 is a Laptop i5 16 GB, not the item on this line/)
        const typed = unwrap(await createRentalInvoice({ contactId: customer.id, invoiceDate: "2026-12-01", paymentTerms: "NET_15", period: { kind: "WEEK", from: "2026-12-01" }, lines: [{ model: { productId: drill.id }, quantity: 1, rate: 1, serials: ["DR-7781"] }], issue: true }))
        expect((await prisma.invoiceItem.findFirstOrThrow({ where: { invoiceId: typed.id } })).description).toMatch(/\nS\/N: DR-7781$/)
        expect(await prisma.rentalAsset.findFirst({ where: { tenantId: tenant.id, serialNumber: "DR-7781" }, select: { status: true, productId: true } })).toEqual({ status: "RENTED", productId: drill.id })
    })

    it("rental screens: units on an invoice and where they are, bill next period, cancel, list views and units on rent", async () => {
        const { tenant, customer } = await setup()
        const inv = await saveRentalInvoice(tenant.id, { ...base(customer.id), lines: [{ model: { modelNo: "LT-5" }, quantity: 2, rate: 1500 }] })
        const view = unwrap(await getRentalInvoiceUnits(inv.id))!
        expect(view.units.map((u) => [u.label, u.state, u.paidUntil])).toEqual([["S/N SN1000", "out", "2026-12-31"], ["S/N SN1001", "out", "2026-12-31"]])
        expect(view).toMatchObject({ canBillNext: true, canCancel: true, next: null })

        const views = await getRentalHireViews()
        expect(views.onRent).toEqual([inv.id])
        const onRent = unwrap(await getUnitsOnRent())
        expect(onRent.units.map((u) => [u.serialNumber, u.invoiceNumber, u.paidUntil])).toEqual([["SN1000", inv.invoiceNumber, "2026-12-31"], ["SN1001", inv.invoiceNumber, "2026-12-31"]])

        // One unit back: the next period bills the other only, and its view links back
        const [first] = await prisma.rentalAsset.findMany({ where: { tenantId: tenant.id, serialNumber: "SN1000" } })
        await receiveRentalUnits(tenant.id, { returnDate: "2026-12-20", units: [{ assetId: first.id, condition: "GOOD" }] })
        expect(unwrap(await getRentalInvoiceUnits(inv.id))!.units.map((u) => [u.state, u.returnedOn])).toEqual([["back", "2026-12-20"], ["out", null]])
        const next = unwrap(await billRentalNextPeriod(inv.id))
        expect(unwrap(await getRentalInvoiceUnits(inv.id))).toMatchObject({ canBillNext: false, canCancel: false, next: { id: next.id, status: "DRAFT" } })
        expect(unwrapError(await billRentalNextPeriod(inv.id))).toMatch(/already been billed/)
        expect(unwrapError(await cancelRentalInvoiceById(inv.id))).toMatch(/next period's invoice first/)

        // A draft's units haven't gone out yet; after issue the next period covers the unit still out
        expect(unwrap(await getRentalInvoiceUnits(next.id))!.units.map((u) => u.state)).toEqual(["waiting"])
        await issueRentalInvoice(tenant.id, next.id)
        expect((await getRentalHireViews()).onRent).toEqual([next.id])
        expect(unwrap(await getUnitsOnRent()).units.map((u) => [u.serialNumber, u.paidUntil])).toEqual([["SN1001", "2027-01-31"]])

        // Cancel the next period: logged, and the unit's paid-until goes back
        expect(unwrap(await cancelRentalInvoiceById(next.id))).toEqual({ done: true })
        expect(await prisma.tenantAuditLog.count({ where: { tenantId: tenant.id, action: "RENTAL_INVOICE_CANCELLED" } })).toBe(1)
        expect(unwrap(await getUnitsOnRent()).units.map((u) => [u.serialNumber, u.paidUntil, u.invoiceId])).toEqual([["SN1001", "2026-12-31", inv.id]])
    })

    it("add units in bulk: one unit per serial, room limited by stock, repeats and serials already on a unit refused", async () => {
        const { tenant } = await setup()
        const drill = await prisma.product.create({ data: { tenantId: tenant.id, name: "Drill", category: "Tools", stockQty: 3 } })
        const items = unwrap(await getBulkUnitItems())
        expect(items.find((i) => i.id === drill.id)?.room).toBe(3)
        expect(items.some((i) => i.name === "Laptop i5 16 GB")).toBe(false) // items with their own serial are one piece
        const bulk = (serials: string, productId: string | null = drill.id) => createRentalUnitsBulk({ productId, name: "Drill", category: "Tools", dailyRate: 50, serials })
        expect(unwrapError(await bulk("D1\nD2\nD3\nD4"))).toMatch(/room for 3 more units/)
        expect(unwrapError(await bulk("D1, d1"))).toMatch(/Listed twice: d1/)
        expect(unwrapError(await bulk("X9\nsn1000", null))).toMatch(/SN1000 is the serial number of Laptop i5 16 GB in inventory/)
        expect(unwrap(await bulk("Serial\nD1\nD2"))).toMatchObject({ count: 2 })
        expect(unwrapError(await bulk("X9\nd2", null))).toMatch(/Already on a unit: D2 \(AST-/)
        expect(await prisma.rentalAsset.count({ where: { tenantId: tenant.id, productId: drill.id, serialNumber: { in: ["D1", "D2"] } } })).toBe(2)
        expect(unwrap(await getBulkUnitItems()).find((i) => i.id === drill.id)?.room).toBe(1)
    })

    it("receive units back: checks the date and each unit, then a partial return with fees and a full return close the rental", async () => {
        const { tenant, customer } = await setup()
        const inv = await saveRentalInvoice(tenant.id, { ...base(customer.id), lines: [{ model: { modelNo: "LT-5" }, quantity: 3, rate: 1000 }] })
        const out = unwrap(await getUnitsOnRent()).units
        const [a, b, c] = out.map((u) => u.assetId)
        expect(unwrapError(await receiveUnitsBack({ returnDate: "2999-01-01", units: [{ assetId: a, condition: "GOOD" }] }))).toMatch(/can't be in the future/)
        expect(unwrapError(await receiveUnitsBack({ returnDate: "2026-12-05", units: [{ assetId: a, condition: "BROKEN" }] }))).toMatch(/condition of each unit/)
        expect(unwrapError(await receiveUnitsBack({ returnDate: "2026-12-05", units: [{ assetId: a, condition: "GOOD", lateFee: -5 }] }))).toMatch(/fees of 0 or more/)
        expect(unwrapError(await receiveUnitsBack({ returnDate: "2026-12-05", units: [] }))).toMatch(/Choose the units/)

        const part = unwrap(await receiveUnitsBack({ returnDate: "2026-12-05", units: [{ assetId: a, condition: "GOOD", lateFee: "" }, { assetId: b, condition: "DAMAGED", damageFee: "500", notes: "Hinge broken" }] }))
        expect(part.returned).toBe(2)
        const charges = await prisma.invoice.findUniqueOrThrow({ where: { id: part.chargesInvoiceId! }, include: { items: true } })
        expect(charges.items.map((i) => i.description)).toEqual(["Damage charge: Laptop i5 16 GB (S/N SN1001). Hinge broken"])
        expect(await prisma.rentalAsset.findUniqueOrThrow({ where: { id: b } })).toMatchObject({ status: "MAINTENANCE" })
        expect(unwrap(await getUnitsOnRent()).units.map((u) => u.assetId)).toEqual([c])
        expect((await getRentalHireViews()).onRent).toEqual([inv.id])

        // Last unit back, no fees: no charges invoice, and the rental is no longer on rent
        expect(unwrap(await receiveUnitsBack({ returnDate: "2026-12-06", units: [{ assetId: c, condition: "EXCELLENT" }] }))).toEqual({ returned: 1, chargesInvoiceId: null })
        expect((await getRentalHireViews()).onRent).toEqual([])
        expect(unwrap(await getRentalInvoiceUnits(inv.id))).toMatchObject({ canBillNext: false })
    })
})
