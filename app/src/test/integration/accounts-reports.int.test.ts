import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { createInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createExpense, updateExpenseStatus } from "@/app/actions/finance/expenses"
import { dayBook, expensesByCategory } from "@/lib/report-accounts"
import { actAs, createCustomer, createTestTenant } from "./helpers"

const blank = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "" }

describe("accounts reports", () => {
    it("day book lists every posted line of the day, balanced; expenses group by category", async () => {
        const { tenant, user } = await createTestTenant({ country: "AE", currency: "AED" })
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { trn: "100000000000003" } as never } })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const inv: CreateInvoicePayload = {
            invoice_number: "INV-DB-1", customer_name: "x", customer_email: "", invoice_date: "2026-11-10", valid_until: "2026-11-10", reference: "", status: "SENT",
            discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "", supplier_state: "", place_of_supply: "",
            supply_type: "intra", contact_id: customer.id, line_items: [{ ...blank, product_name: "Service", qty: 1, unit_price: 1000, tax_percent: 5 }],
        }
        expect((await createInvoice(inv)).error).toBeNull()

        const rent = await prisma.account.create({ data: { tenantId: tenant.id, code: "5200", name: "Rent", type: "EXPENSE" } as never })
        const cash = await prisma.account.findFirst({ where: { tenantId: tenant.id, type: "ASSET" } }) ?? await prisma.account.create({ data: { tenantId: tenant.id, code: "1000", name: "Cash", type: "ASSET" } as never })
        const e1 = await createExpense({ title: "Office rent", category: "Rent & Facilities", accountId: rent.id, paymentAccountId: cash.id, amount: 500, taxAmount: 25, expenseDate: "2026-11-10", status: "PAID", autoPostJournal: true })
        expect(e1.error).toBeUndefined()
        await createExpense({ title: "Rent deposit", category: "Rent & Facilities", accountId: rent.id, paymentAccountId: cash.id, amount: 300, expenseDate: "2026-11-20", status: "APPROVED", autoPostJournal: false })
        await createExpense({ title: "Waiting", category: "Travel", accountId: rent.id, paymentAccountId: cash.id, amount: 999, expenseDate: "2026-11-20", status: "PENDING_APPROVAL", autoPostJournal: false })

        const day = (await dayBook(tenant.id, "2026-11-10", "2026-11-10")).lines
        expect(day.length).toBeGreaterThanOrEqual(4)
        const debit = day.reduce((s, l) => s + l.debit, 0)
        const credit = day.reduce((s, l) => s + l.credit, 0)
        expect(debit).toBeCloseTo(credit, 2)
        expect(new Set(day.map((l) => l.source))).toEqual(new Set(["Invoice", "Expense"]))
        expect((await dayBook(tenant.id, "2026-11-11", "2026-11-11")).lines).toEqual([])

        // Paid later: its journal keeps the expense date (20 Nov), not the day it was marked paid
        const later = await createExpense({ title: "Cleaning", category: "Rent & Facilities", accountId: rent.id, paymentAccountId: cash.id, amount: 40, expenseDate: "2026-11-20", status: "PENDING_APPROVAL", autoPostJournal: true })
        expect(later.error).toBeUndefined()
        const cleaning = await prisma.expense.findFirstOrThrow({ where: { tenantId: tenant.id, title: "Cleaning" } })
        expect((await updateExpenseStatus(cleaning.id, "PAID" as never)).error).toBeUndefined()
        expect((await dayBook(tenant.id, "2026-11-20", "2026-11-20")).lines.some((l) => l.reference.startsWith("EXP"))).toBe(true)

        // Two "Mark paid" at once post one journal
        await createExpense({ title: "Twice", category: "Misc", accountId: rent.id, paymentAccountId: cash.id, amount: 10, expenseDate: "2026-11-21", status: "PENDING_APPROVAL", autoPostJournal: true })
        const twice = await prisma.expense.findFirstOrThrow({ where: { tenantId: tenant.id, title: "Twice" } })
        await Promise.all([updateExpenseStatus(twice.id, "PAID" as never), updateExpenseStatus(twice.id, "PAID" as never)])
        expect(await prisma.journalEntry.count({ where: { tenantId: tenant.id, reference: twice.expenseNumber } })).toBe(1)

        const ex = await expensesByCategory(tenant.id, "2026-11-01", "2026-11-30")
        expect(ex.rows).toEqual([{ category: "Rent & Facilities", count: 3, amount: 840, tax: 25, total: 865 }, { category: "Misc", count: 1, amount: 10, tax: 0, total: 10 }])

        const other = await createTestTenant()
        expect((await dayBook(other.tenant.id, "2026-11-10", "2026-11-10")).lines).toEqual([])
    })
})
