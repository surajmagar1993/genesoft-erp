import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createInvoice } from "@/app/actions/sales/invoices"
import { createPayment } from "@/app/actions/finance/payments"
import { createCreditNote } from "@/app/actions/sales/credit-notes"
import { syncLedger } from "@/lib/ledger"
import { trialBalance } from "@/lib/accounting-reports"
import { buildTallyExport, saveIssuedTallyNames } from "@/lib/tally-export"
import { tallyMastersXml, tallyVouchersXml } from "@/lib/tally-xml"
import { actAs, createTestTenant } from "./helpers"

const line = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "" }
const invoice = (contactId: string, date: string) => ({
    invoice_number: "", customer_name: "Acme", customer_email: "", invoice_date: date, valid_until: date, reference: "", status: "SENT", discount: 0, discount_type: "PERCENT",
    notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "", supplier_state: "", place_of_supply: "Maharashtra", supply_type: "intra", contact_id: contactId,
    line_items: [{ ...line, product_name: "Consulting", qty: 1, unit_price: 2500, tax_percent: 18 }],
}) as never

describe("Tally export (Phase 7)", () => {
    it("exports the period's ledger as balanced vouchers, with parties bill-wise and opening balances on the first day", async () => {
        const { tenant, user } = await createTestTenant() // India, financial year from April
        actAs(user)
        const t = tenant.id
        const acme = await prisma.contact.create({ data: { tenantId: t, displayName: "Acme", gstin: "27AAAAA0000A1Z5", billingAddress: { street: "1 MG Road", city: "Pune", state: "Maharashtra", zip: "411001", country: "IN" } } })
        await prisma.contact.create({ data: { tenantId: t, displayName: "ACME" } }) // same name, later
        const vendor = await prisma.contact.create({ data: { tenantId: t, displayName: "Supplier Co" } })

        // Last financial year: an invoice of 2,950, 1,000 paid
        const old = (await createInvoice(invoice(acme.id, "2026-03-15"))).id!
        await createPayment({ invoice_id: old, contact_id: acme.id, amount: 1000, payment_date: "2026-03-20", payment_method: "UPI" })
        // This year, before the period: rent of 300 from the bank (an expense account)
        const rent = await prisma.account.create({ data: { tenantId: t, code: "6100", name: "Rent", type: "EXPENSE" } })
        const bank = await prisma.account.findFirst({ where: { tenantId: t, code: "1120" } })
        await prisma.journalEntry.create({
            data: { tenantId: t, entryNumber: "JE-1", date: new Date("2026-09-01T00:00:00Z"), narration: "Rent", totalDebit: 300, totalCredit: 300, lines: { create: [
                { tenantId: t, accountId: rent.id, debit: 300 },
                { tenantId: t, accountId: bank!.id, credit: 300 },
            ] } },
        })

        // The period, October 2026
        const inv = (await createInvoice(invoice(acme.id, "2026-10-01"))).id!
        const oldNo = (await prisma.invoice.findUniqueOrThrow({ where: { id: old } })).invoiceNumber
        const invNo = (await prisma.invoice.findUniqueOrThrow({ where: { id: inv } })).invoiceNumber
        await createPayment({ invoice_id: old, contact_id: acme.id, amount: 1950, payment_date: "2026-10-05", payment_method: "BANK_TRANSFER" })
        await createPayment({ invoice_id: inv, contact_id: acme.id, amount: 1000, payment_date: "2026-10-06", payment_method: "CASH" })
        unwrap(await createCreditNote({ contactId: acme.id, invoiceId: inv, issueDate: "2026-10-10", reason: "GOODS_RETURN" as never, items: [{ description: "Return", quantity: 1, unitPrice: 500, taxRate: 18 }] }))
        const bill = await prisma.bill.create({ data: { tenantId: t, contactId: vendor.id, billNumber: "B-77", status: "OPEN", billDate: new Date("2026-10-12T00:00:00Z"), subtotal: 1000, taxAmount: 180, total: 1180, currencyCode: "INR" } as never })
        await syncLedger(t, { kind: "bill", id: bill.id })
        await createPayment({ bill_id: bill.id, contact_id: vendor.id, amount: 1180, payment_date: "2026-10-20", payment_method: "BANK_TRANSFER", type: "OUTBOUND" })
        // After the period: left out
        await createInvoice(invoice(acme.id, "2026-11-02"))

        const x = await buildTallyExport(t, "2026-10-01", "2026-10-31")
        const sumOf = (xs: { amount: number }[]) => Math.round(xs.reduce((s, e) => s + e.amount, 0) * 100) / 100

        // Vouchers: one per journal, each balanced
        expect(Object.fromEntries(x.summary.vouchers.map((v) => [v.type, v.count]))).toEqual({ Sales: 1, Receipt: 2, "Credit Note": 1, Purchase: 1, Payment: 1 })
        for (const v of x.vouchers) expect(sumOf(v.entries)).toBe(0)
        expect(x.summary.totalDebit).toBe(x.summary.totalCredit)
        const party = (type: string) => x.vouchers.filter((v) => v.type === type).map((v) => v.entries.find((e) => e.party))
        expect(party("Sales")).toEqual([expect.objectContaining({ ledger: "Acme", amount: 2950, bill: { type: "New Ref", name: invNo } })])
        expect(party("Receipt").map((e) => e!.bill)).toEqual([{ type: "Agst Ref", name: oldNo }, { type: "Agst Ref", name: invNo }])
        expect(party("Credit Note")).toEqual([expect.objectContaining({ amount: -590, bill: { type: "Agst Ref", name: invNo } })])
        expect(party("Purchase")).toEqual([expect.objectContaining({ ledger: "Supplier Co", amount: -1180, bill: { type: "New Ref", name: "B-77" } })])
        expect(party("Payment")).toEqual([expect.objectContaining({ ledger: "Supplier Co", amount: 1180, bill: { type: "Agst Ref", name: "B-77" } })])
        const sale = x.vouchers.find((v) => v.type === "Sales")!
        expect(sale.entries.map((e) => [e.ledger, e.amount]).sort()).toEqual([["Acme", 2950], ["CGST Payable", -225], ["SGST Payable", -225], ["Sales Revenue", -2500]].sort())

        // Masters: openings on 1 Oct add up to zero and match the trial balance the day before
        const ledger = (name: string) => x.ledgers.find((l) => l.name === name)!
        expect(sumOf(x.ledgers.map((l) => ({ amount: l.opening })))).toBe(0)
        expect(ledger("Acme")).toMatchObject({ parent: "Sundry Debtors", opening: 1950, billWise: true, bills: [{ name: oldNo, date: "2026-03-15", amount: 1950 }], gstin: "27AAAAA0000A1Z5", state: "Maharashtra", country: "India", gstRegistration: "Regular" })
        expect(ledger("Supplier Co")).toMatchObject({ parent: "Sundry Creditors", opening: 0, gstRegistration: "Unregistered" })
        expect(ledger("CGST Payable")).toMatchObject({ parent: "Duties & Taxes", dutyHead: "Central Tax" })
        // Tally has no openings on income and expense ledgers: profit before the period (2,500 sales − 300 rent) is retained earnings
        expect(x.ledgers.find((l) => /Retained Earnings/.test(l.name))).toMatchObject({ parent: "Reserves & Surplus", opening: -2200 })
        expect(x.ledgers.some((l) => l.name === "Rent")).toBe(false)
        // Receipts are numbered on their own; the invoice they pay stays the reference
        const receipts = x.vouchers.filter((v) => v.type === "Receipt")
        expect(new Set(receipts.map((v) => v.number)).size).toBe(2)
        expect(receipts.map((v) => v.reference)).toEqual([oldNo, invNo])
        const tb = await trialBalance(t, "2026-09-30")
        const tbBank = tb.rows.find((r) => r.code === "1120")!
        expect(ledger(tbBank.name)).toMatchObject({ parent: "Bank Accounts", opening: tbBank.debit - tbBank.credit })
        expect(x.ledgers.filter((l) => /^acme/i.test(l.name))).toHaveLength(1) // the second Acme has nothing to export

        // Files
        expect(tallyMastersXml(x.ledgers)).toContain("<PARTYGSTIN>27AAAAA0000A1Z5</PARTYGSTIN>")
        expect(tallyVouchersXml(x.vouchers).match(/<VOUCHER /g)).toHaveLength(6)

        expect(x.summary.currency).toBe("INR")
        await expect(buildTallyExport(t, "2026-10-31", "2026-10-01")).rejects.toThrow(/after the end date/)
        await expect(buildTallyExport(t, "2026-02-30", "2026-10-01")).rejects.toThrow(/start and end date/)
    })

    it("keeps each ledger's name from its first download, after renames and when a new customer takes the old name", async () => {
        const { tenant, user } = await createTestTenant()
        actAs(user)
        const t = tenant.id
        const acme = await prisma.contact.create({ data: { tenantId: t, displayName: "Acme" } })
        await createInvoice(invoice(acme.id, "2026-10-01"))
        const sales = await prisma.account.findFirstOrThrow({ where: { tenantId: t, code: "4100" } })
        const ledgerNamesOf = async () => (await buildTallyExport(t, "2026-10-01", "2026-10-31")).ledgers.map((l) => l.name)

        const first = await buildTallyExport(t, "2026-10-01", "2026-10-31")
        expect(first.newNames.map((n) => n.sourceId)).toEqual(expect.arrayContaining([acme.id, sales.id]))
        // Only a download saves names: before one, a rename shows up
        await saveIssuedTallyNames(t, first.newNames)
        await saveIssuedTallyNames(t, first.newNames) // a second download changes nothing
        expect(await prisma.tallyLedgerName.count({ where: { tenantId: t } })).toBe(first.newNames.length)
        expect((await buildTallyExport(t, "2026-10-01", "2026-10-31")).newNames).toEqual([])

        await prisma.contact.update({ where: { id: acme.id }, data: { displayName: "Acme Industries" } })
        await prisma.account.update({ where: { id: sales.id }, data: { name: "Revenue" } })
        const salesName = first.ledgers.find((l) => l.name === first.newNames.find((n) => n.sourceId === sales.id)!.name)!.name
        const newAcme = await prisma.contact.create({ data: { tenantId: t, displayName: "Acme" } })
        await createInvoice(invoice(newAcme.id, "2026-10-02"))

        const names = await ledgerNamesOf()
        expect(names).toContain("Acme")
        expect(names).toContain(salesName)
        expect(names).not.toContain("Acme Industries")
        expect(names).not.toContain("Revenue")
        // The new customer called Acme gets its own ledger
        expect(names.filter((n) => n.startsWith("Acme (")).length).toBe(1)
    })
})
