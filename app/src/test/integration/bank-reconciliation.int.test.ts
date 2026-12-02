import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { postToLedger } from "@/lib/ledger"
import { createInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { createPayment } from "@/app/actions/finance/payments"
import { saveApprovalRule } from "@/app/actions/approvals"
import {
    deleteStatement, excludeLine, expenseFromLine, finishStatement, getBankingPage, importStatement, matchLine, reopenStatement, saveBankAccount, transferFromLine, unmatchLine,
} from "@/app/actions/finance/bank-reconciliation"
import { actAs, addUser, createCustomer, createTestTenant } from "./helpers"

const blank = { cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "" }
const invoice = (contactId: string, date: string): CreateInvoicePayload => ({
    invoice_number: "INV-B1", customer_name: "x", customer_email: "", invoice_date: date, valid_until: date, reference: "", status: "SENT",
    discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "", supplier_state: "", place_of_supply: "",
    supply_type: "intra", contact_id: contactId, line_items: [{ ...blank, product_name: "Service", qty: 1, unit_price: 1000, tax_percent: 0 }],
})
const mapping = { date: "Date", description: "Narration", reference: "Ref", debit: "Withdrawal", credit: "Deposit", balance: "Balance", dateOrder: "DMY" as const }
const CSV = [
    "Date,Narration,Ref,Withdrawal,Deposit,Balance",
    "03/11/2026,NEFT from customer,UTR123,,1000.00,1500.00",
    "05/11/2026,Bank charges,,25.00,,1475.00",
    "06/11/2026,Cash withdrawal,,200.00,,1275.00",
].join("\n")

describe("bank reconciliation (Phase 6 Step 6)", () => {
    it("imports a statement once, matches payments, records charges and transfers, follows rebuilt journals and finishes only when everything adds up", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "AE", currency: "AED" })
        const staff = await addUser(tenant.id, "USER")
        actAs(admin)
        const c = await createCustomer(tenant.id)
        const inv = (await createInvoice(invoice(c.id, "2026-11-02"))).id!
        const payId = (await createPayment({ invoice_id: inv, contact_id: c.id, amount: 1000, payment_date: "2026-11-03", payment_method: "BANK_TRANSFER", reference: "UTR123" } as never)).id!
        const bankLedger = await prisma.account.findFirstOrThrow({ where: { tenantId: tenant.id, code: "1120" } })
        const cash = await prisma.account.create({ data: { tenantId: tenant.id, code: "1111", name: "Petty cash", type: "ASSET" } as never })
        const charges = await prisma.account.create({ data: { tenantId: tenant.id, code: "5901", name: "Bank charges", type: "EXPENSE" } as never })

        // Only Finance FULL sets up bank accounts; the ledger account must be an asset or liability
        actAs(staff)
        expect(await saveBankAccount(null, { accountName: "Main", bankName: "Bank", accountNumber: "001", ledgerAccountId: bankLedger.id })).toMatchObject({ success: false })
        actAs(admin)
        expect(await saveBankAccount(null, { accountName: "Main", bankName: "Bank", accountNumber: "001", ledgerAccountId: charges.id })).toMatchObject({ success: false })
        const { id: bankId } = unwrap(await saveBankAccount(null, { accountName: "Main", bankName: "Bank", accountNumber: "001", ledgerAccountId: bankLedger.id }))

        // Import: balances read from the file; the same file again adds nothing; a bad row stops the whole import
        actAs(staff)
        expect(await importStatement(bankId, `${CSV}\n32/11/2026,Bad,,1,,`, mapping)).toMatchObject({ success: false, error: expect.stringMatching(/Nothing imported/) })
        const imp = unwrap(await importStatement(bankId, CSV, mapping))
        expect(imp).toMatchObject({ added: 3, skipped: 0 })
        expect(await importStatement(bankId, CSV, mapping)).toMatchObject({ success: false, error: expect.stringMatching(/imported before/) })
        let page = unwrap(await getBankingPage(bankId))
        expect(page.account?.csvMapping?.dateOrder).toBe("DMY")
        expect(page.statement).toMatchObject({ opening: 500, closing: 1275, linesTotal: 775, difference: 0 })
        const [incoming, charge, withdrawal] = page.lines

        // The payment's journal is suggested for the deposit; wrong amounts are refused
        const payJournal = incoming.suggestions[0]
        expect(payJournal?.reference).toBeTruthy()
        expect(await matchLine(charge.id, payJournal.journalId)).toMatchObject({ success: false, error: expect.stringMatching(/amounts differ/) })
        unwrap(await matchLine(incoming.id, payJournal.journalId))
        expect(await matchLine(incoming.id, payJournal.journalId)).toMatchObject({ success: false })

        // Unmatched lines block finishing
        actAs(admin)
        expect(await finishStatement(page.statement!.id)).toMatchObject({ success: false, error: expect.stringMatching(/2 lines are still unmatched/) })

        // Charges become an expense paid from this bank; the withdrawal a transfer to cash (Finance FULL)
        actAs(staff)
        expect(unwrap(await expenseFromLine(charge.id, charges.id, ""))).toEqual({ status: "MATCHED" })
        expect(await prisma.expense.count({ where: { tenantId: tenant.id, totalAmount: 25, paymentAccountId: bankLedger.id } })).toBe(1)
        expect(await transferFromLine(withdrawal.id, cash.id)).toMatchObject({ success: false })
        actAs(admin)
        expect(await transferFromLine(withdrawal.id, bankLedger.id)).toMatchObject({ success: false, error: expect.stringMatching(/other bank/) })
        unwrap(await transferFromLine(withdrawal.id, cash.id))
        const cashLines = await prisma.journalEntryLine.findMany({ where: { tenantId: tenant.id, accountId: cash.id } })
        expect(cashLines.map((l) => [Number(l.debit), Number(l.credit)])).toEqual([[200, 0]])

        // The payment is edited after matching: its journal is rebuilt and the match follows it
        await prisma.payment.update({ where: { id: payId }, data: { paymentDate: new Date("2026-11-04T00:00:00Z") } })
        await postToLedger(tenant.id, { kind: "payment", id: payId })
        page = unwrap(await getBankingPage(bankId))
        expect(page.lines[0].status).toBe("MATCHED")
        expect(page.lines[0].match?.journalId).not.toBe(payJournal.journalId)
        expect(page.statement).toMatchObject({ unclearedCount: 0 })

        // Finish (Finance FULL); a finished statement is frozen until reopened with a reason
        actAs(staff)
        expect(await finishStatement(page.statement!.id)).toMatchObject({ success: false })
        actAs(admin)
        unwrap(await finishStatement(page.statement!.id))
        expect(await unmatchLine(incoming.id)).toMatchObject({ success: false, error: expect.stringMatching(/finished/) })
        expect(await deleteStatement(page.statement!.id)).toMatchObject({ success: false })
        expect(await reopenStatement(page.statement!.id, " ")).toMatchObject({ success: false })
        // An entry on a finished statement rebuilt later: the line follows it, so the new entry can't be matched again
        const finishedJournal = (await prisma.bankTransaction.findUniqueOrThrow({ where: { id: incoming.id } })).journalEntryId
        await prisma.payment.update({ where: { id: payId }, data: { paymentDate: new Date("2026-11-03T00:00:00Z") } })
        await postToLedger(tenant.id, { kind: "payment", id: payId })
        page = unwrap(await getBankingPage(bankId, page.statement!.id))
        expect(page.lines[0]).toMatchObject({ status: "RECONCILED" })
        expect(page.lines[0].match?.journalId).not.toBe(finishedJournal)
        expect(page.statement).toMatchObject({ unclearedCount: 0 })
        // Its ledger account can't change while lines are matched to entries on it
        expect(await saveBankAccount(bankId, { accountName: "Main", bankName: "Bank", accountNumber: "001", ledgerAccountId: cash.id })).toMatchObject({ success: false, error: expect.stringMatching(/unmatch/) })
        unwrap(await reopenStatement(page.statement!.id, "Wrong charge account"))
        unwrap(await unmatchLine(incoming.id))
        unwrap(await excludeLine(incoming.id, true))
        expect(await prisma.tenantAuditLog.count({ where: { tenantId: tenant.id, action: { in: ["BANK_STATEMENT_RECONCILED", "BANK_STATEMENT_REOPENED"] } } })).toBe(2)

        // With an expense approval rule the expense waits, and the line stays open
        unwrap(await saveApprovalRule(null, { docType: "EXPENSE", minAmount: 0, steps: [{ approver: "ADMIN" }] }))
        // A file overlapping the last import: only the new line is added and the statement still adds up
        const second = unwrap(await importStatement(bankId, "Date,Narration,Ref,Withdrawal,Deposit,Balance\n06/11/2026,Cash withdrawal,,200.00,,1275.00\n10/11/2026,Card fee,,5.00,,1270.00", mapping))
        expect(second).toMatchObject({ added: 1, skipped: 1 })
        expect(unwrap(await getBankingPage(bankId, second.statementId)).statement).toMatchObject({ opening: 1275, closing: 1270, difference: 0 })
        const feeLine = await prisma.bankTransaction.findFirstOrThrow({ where: { tenantId: tenant.id, statementId: second.statementId } })
        expect(unwrap(await expenseFromLine(feeLine.id, charges.id, "Card fee"))).toEqual({ status: "WAITING" })
        expect((await prisma.bankTransaction.findUniqueOrThrow({ where: { id: feeLine.id } })).status).toBe("UNMATCHED")

        // A statement imported wrongly can be deleted; its ledger entries stay
        unwrap(await deleteStatement(second.statementId))
        expect(await prisma.bankTransaction.count({ where: { tenantId: tenant.id, statementId: second.statementId } })).toBe(0)
        expect(await prisma.journalEntry.count({ where: { tenantId: tenant.id, status: "POSTED" } })).toBeGreaterThan(2)

        // A one-day file listed newest first: the running balance gives the order
        const { id: card } = unwrap(await saveBankAccount(null, { accountName: "Card", bankName: "Bank", accountNumber: "002", ledgerAccountId: cash.id }))
        const day = unwrap(await importStatement(card, "Date,Narration,Ref,Withdrawal,Deposit,Balance\n12/11/2026,Later,,50.00,,950.00\n12/11/2026,Earlier,,,200.00,1000.00", mapping))
        expect(unwrap(await getBankingPage(card, day.statementId)).statement).toMatchObject({ opening: 800, closing: 950, difference: 0 })
    })
})
