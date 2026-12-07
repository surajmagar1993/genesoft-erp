import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { receiveRentalUnits, saveRentalInvoice } from "@/lib/rental-invoices"
import { collectRentalDeposit, deleteRentalDeposit, depositsForInvoice, keepRentalDeposit, refundRentalDeposit } from "@/lib/rental-deposits"
import { trialBalance } from "@/lib/accounting-reports"
import { rebuildLedger, syncLedger } from "@/lib/ledger"
import { buildTallyExport } from "@/lib/tally-export"
import { deletePayment } from "@/app/actions/finance/payments"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const err = async (p: Promise<unknown>) => { try { await p; return "" } catch (e) { return e instanceof Error ? e.message : String(e) } }

async function setup() {
    const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR", plan: "PRO" })
    actAs(user)
    const customer = await createCustomer(tenant.id)
    const other = await createCustomer(tenant.id)
    const wh = await prisma.warehouse.create({ data: { tenantId: tenant.id, name: "Main", code: "MAIN", isDefault: true } })
    const p = await prisma.product.create({ data: { tenantId: tenant.id, name: "Projector", modelNo: "PJ-1", serialNo: "PJ100", stockQty: 1 } })
    await prisma.warehouseStock.create({ data: { tenantId: tenant.id, warehouseId: wh.id, productId: p.id, quantity: 1 } })
    const rental = (issue: boolean) => saveRentalInvoice(tenant.id, {
        contactId: customer.id, invoiceDate: "2026-12-01", paymentTerms: "NET_15", period: { kind: "MONTH", from: "2026-12-01" },
        lines: [{ model: { modelNo: "PJ-1" }, quantity: 1, rate: 1500 }], issue,
    })
    return { tenant, customer, other, rental }
}

/** Debit minus credit of one account code in the trial balance */
async function bal(tenantId: string, code: string) {
    const tb = await trialBalance(tenantId, "2026-12-31")
    const r = tb.rows.find((x) => x.code === code)
    return r ? Math.round((r.debit - r.credit) * 100) / 100 : 0
}

describe("rental deposits", () => {
    it("collect, keep against the charges invoice, refund the rest: deposits held is a liability that ends at zero, in the trial balance, the rebuild and Tally", async () => {
        const { tenant, customer, other, rental } = await setup()
        const t = tenant.id
        const draft = await rental(false)
        expect(await err(collectRentalDeposit(t, { invoiceId: draft.id, amount: 5000, receivedOn: "2026-12-01", paymentMethod: "CASH" }))).toMatch(/Issue the rental invoice/)
        await prisma.invoice.delete({ where: { id: draft.id } })
        const inv = await rental(true)

        expect(await err(collectRentalDeposit(t, { invoiceId: inv.id, amount: 0, receivedOn: "2026-12-01", paymentMethod: "CASH" }))).toMatch(/greater than zero/)
        expect(await err(collectRentalDeposit(t, { invoiceId: inv.id, amount: 10, receivedOn: "2026-12-01", paymentMethod: "BITCOIN" }))).toMatch(/how the money was paid/)
        const dep = await collectRentalDeposit(t, { invoiceId: inv.id, amount: 5000, receivedOn: "2026-12-01", paymentMethod: "CASH", reference: "R-1" })
        // Money in, owed back: cash up, deposits held (2600) a credit, the customer's statement untouched (1,770 rent)
        expect(await bal(t, "1110")).toBe(5000)
        expect(await bal(t, "2600")).toBe(-5000)
        expect(Number((await prisma.contact.findUniqueOrThrow({ where: { id: customer.id } })).balance)).toBe(1770)

        // Damaged on return: a 500 charge (590 with GST) kept from the deposit
        const asset = await prisma.rentalHire.findFirstOrThrow({ where: { tenantId: t }, select: { assetId: true } })
        const back = await receiveRentalUnits(t, { returnDate: "2026-12-05", units: [{ assetId: asset.assetId, condition: "DAMAGED", damageFee: 500 }] })
        const chargesId = back.chargesInvoiceId!
        const otherInv = await prisma.invoice.create({ data: { tenantId: t, contactId: other.id, invoiceNumber: "X-1", invoiceDate: new Date("2026-12-02"), dueDate: new Date("2026-12-02"), status: "SENT", subtotal: 100, total: 100, currencyCode: "INR", billTo: {} } })
        await syncLedger(t, { kind: "invoice", id: otherInv.id })
        expect(await err(keepRentalDeposit(t, { depositId: dep.id, invoiceId: otherInv.id, amount: 100, on: "2026-12-05" }))).toMatch(/another customer/)
        expect(await err(keepRentalDeposit(t, { depositId: dep.id, invoiceId: chargesId, amount: 600, on: "2026-12-05" }))).toMatch(/590\.00 left to pay/)
        await keepRentalDeposit(t, { depositId: dep.id, invoiceId: chargesId, amount: 590, on: "2026-12-05" })
        expect((await prisma.invoice.findUniqueOrThrow({ where: { id: chargesId } })).status).toBe("PAID")
        expect(await bal(t, "2600")).toBe(-4410)
        expect(Number((await prisma.contact.findUniqueOrThrow({ where: { id: customer.id } })).balance)).toBe(1770)
        expect(await err(deleteRentalDeposit(t, dep.id))).toMatch(/already kept or refunded/)

        expect(await err(refundRentalDeposit(t, { depositId: dep.id, amount: 4410.01, on: "2026-12-06", paymentMethod: "BANK_TRANSFER" }))).toMatch(/Only INR 4410\.00/)
        const refund = await refundRentalDeposit(t, { depositId: dep.id, amount: 4410, on: "2026-12-06", paymentMethod: "BANK_TRANSFER" })
        expect(await prisma.rentalDeposit.findUniqueOrThrow({ where: { id: dep.id } })).toMatchObject({ status: "SETTLED" })
        expect(await bal(t, "2600")).toBe(0)
        expect(await bal(t, "1120")).toBe(-4410)

        const view = await depositsForInvoice(t, inv.id)
        expect(view.deposits[0]).toMatchObject({ amount: 5000, kept: 590, refunded: 4410, held: 0, settled: true })
        const chargesNo = (await prisma.invoice.findUniqueOrThrow({ where: { id: chargesId } })).invoiceNumber
        expect(view.deposits[0].uses.map((u) => [u.kind, u.amount, u.invoiceNumber])).toEqual([["kept", 590, chargesNo], ["refunded", 4410, null]])

        // Tally: the deposit is a Receipt to the deposits ledger (no customer line), the use a Journal against the charges invoice
        const x = await buildTallyExport(t, "2026-12-01", "2026-12-31")
        const receipt = x.vouchers.find((v) => v.type === "Receipt" && v.entries.some((e) => e.ledger === "Security Deposits Held"))!
        expect(receipt.entries.map((e) => [e.ledger, e.amount, !!e.party]).sort()).toEqual([["Cash", 5000, false], ["Security Deposits Held", -5000, false]].sort())
        expect(x.summary.totalDebit).toBe(x.summary.totalCredit)

        // The refund taken back: the money is held again; the rebuild gives the same books
        expect((await deletePayment(refund.paymentId)).error).toBeNull()
        expect(await prisma.rentalDeposit.findUniqueOrThrow({ where: { id: dep.id } })).toMatchObject({ status: "HELD", settledOn: null })
        expect(Number((await prisma.rentalDeposit.findUniqueOrThrow({ where: { id: dep.id } })).refunded)).toBe(0)
        expect(await bal(t, "2600")).toBe(-4410)
        const before = await trialBalance(t, "2026-12-31")
        expect((await rebuildLedger(t)).failed).toEqual([])
        expect((await trialBalance(t, "2026-12-31")).rows).toEqual(before.rows)
    })

    it("a deposit entered by mistake can be deleted while untouched, and its journal goes with it", async () => {
        const { tenant, rental } = await setup()
        const inv = await rental(true)
        const dep = await collectRentalDeposit(tenant.id, { invoiceId: inv.id, amount: 2000, receivedOn: "2026-12-01", paymentMethod: "UPI" })
        expect(await bal(tenant.id, "1120")).toBe(2000)
        await deleteRentalDeposit(tenant.id, dep.id)
        expect(await bal(tenant.id, "1120")).toBe(0)
        expect(await bal(tenant.id, "2600")).toBe(0)
    })
})
