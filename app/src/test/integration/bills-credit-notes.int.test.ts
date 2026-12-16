import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createInvoice, type CreateInvoicePayload } from "@/app/actions/sales/invoices"
import { applyCreditToInvoice, createCreditNote, getCreditNote, recordCreditNoteRefund, sendCreditNoteEmail, voidCreditNote } from "@/app/actions/sales/credit-notes"
import { creditNoteAsInvoiceView } from "@/lib/quote-view"
import { standardInvoiceData } from "@/lib/invoice-standard"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"
import { GET as creditNotePdf } from "@/app/api/credit-notes/[id]/pdf/route"
import { createPayment } from "@/app/actions/finance/payments"
import { deleteDraftBills } from "@/app/actions/finance/bills"
import { loadBillList } from "@/app/(dashboard)/finance/bills/bill-list-data"
import { loadCreditNoteList } from "@/app/(dashboard)/sales/credit-notes/credit-note-list-data"
import { actAs, addUser, createCustomer, createTestTenant } from "./helpers"

const bill = (tenantId: string, contactId: string, billNumber: string, status: "DRAFT" | "OPEN" | "PAID", dueDate: string) =>
    prisma.bill.create({ data: { tenantId, contactId, billNumber, status, billDate: new Date("2026-10-01"), dueDate: new Date(dueDate), subtotal: 1000, taxAmount: 0, total: 1000, currencyCode: "INR" } })

const invoice = (contactId: string): CreateInvoicePayload => ({
    invoice_number: "", customer_name: "Acme", customer_email: "", invoice_date: "2026-10-01", valid_until: "2099-01-31", reference: "",
    status: "SENT", discount: 0, discount_type: "PERCENT", notes: "", terms_and_conditions: "", supplier_gstin: "", customer_gstin: "",
    supplier_state: "", place_of_supply: "Maharashtra", supply_type: "intra", contact_id: contactId,
    line_items: [{ cgst_percent: 0, sgst_percent: 0, igst_percent: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, hsn_sac: "", description: "", product_name: "Service", qty: 1, unit_price: 1000, tax_percent: 0 }],
})

describe("bills list", () => {
    it("views pick drafts, unpaid and overdue; rows carry what's paid; bulk delete takes drafts only, managers only", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const vendor = await createCustomer(tenant.id, "Supplier Co")
        const draft = await bill(tenant.id, vendor.id, "B-1", "DRAFT", "2099-01-01")
        const late = await bill(tenant.id, vendor.id, "B-2", "OPEN", "2020-01-01")
        await bill(tenant.id, vendor.id, "B-3", "PAID", "2020-01-01")
        await createPayment({ bill_id: late.id, contact_id: vendor.id, amount: 400, payment_date: "2026-10-05", payment_method: "BANK_TRANSFER", type: "OUTBOUND", reference: "", notes: "", currency_code: "INR" })

        expect((await loadBillList({ view: "draft" })).bills.map((b) => b.bill_number)).toEqual(["B-1"])
        const overdue = (await loadBillList({ view: "overdue" })).bills
        expect(overdue.map((b) => b.bill_number)).toEqual(["B-2"])
        expect(overdue[0].amount_paid).toBe(400)
        expect((await loadBillList({ view: "constructor" })).total).toBe(3)
        expect((await loadBillList({ search: "b-3" })).bills.map((b) => b.bill_number)).toEqual(["B-3"])

        const clerk = await addUser(tenant.id, "USER")
        actAs(clerk)
        expect((await deleteDraftBills([draft.id])).success).toBe(false)
        actAs(user)
        expect(unwrap(await deleteDraftBills([draft.id, late.id]))).toMatchObject({ done: 1, skipped: 1 })
        expect(await prisma.bill.count({ where: { tenantId: tenant.id } })).toBe(2)
    })
})

describe("credit notes", () => {
    it("the note shows where it was used, its refunds and the customer's unpaid invoices; list views follow", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const inv = await createInvoice(invoice(customer.id))
        const { id } = unwrap(await createCreditNote({ contactId: customer.id, reason: "OVERBILLING" as never, items: [{ description: "Adjustment", quantity: 1, unitPrice: 500, taxRate: 0 }] }))

        let note = (await getCreditNote(id))!
        expect(note.openInvoices).toEqual([expect.objectContaining({ id: inv.id, balanceDue: 1000 })])
        unwrap(await applyCreditToInvoice({ creditNoteId: id, invoiceId: inv.id!, amount: 300 }))
        unwrap(await recordCreditNoteRefund({ creditNoteId: id, amount: 50, refundDate: "2026-10-10", paymentMethod: "BANK_TRANSFER" }))
        note = (await getCreditNote(id))!
        expect(note.applications).toEqual([expect.objectContaining({ invoiceId: inv.id, amount: 300 })])
        expect(note.refunds.map((r) => r.amount)).toEqual([50])
        expect(note.remainingBalance).toBe(150)
        expect(note.openInvoices[0].balanceDue).toBe(700)

        expect((await loadCreditNoteList({ view: "open" })).total).toBe(1)
        expect((await loadCreditNoteList({ view: "void" })).total).toBe(0)
        expect(await getCreditNote("not-a-uuid")).toBeNull()
    })
})

describe("credit note PDF and email", () => {
    it("prints in the Standard layout as a credit note for its invoice; email for managers, never a void note", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const customer = await createCustomer(tenant.id)
        const inv = await createInvoice(invoice(customer.id))
        const { id } = unwrap(await createCreditNote({ contactId: customer.id, invoiceId: inv.id!, reason: "OVERBILLING" as never, items: [{ description: "Overcharge", quantity: 2, unitPrice: 100, taxRate: 18 }] }))
        const saved = await prisma.creditNote.findFirstOrThrow({ where: { id } })

        const view = (await creditNoteAsInvoiceView(tenant.id, id))!
        expect(view.doc_kind).toBe("credit_note")
        const { invoiceNumber } = await prisma.invoice.findFirstOrThrow({ where: { id: inv.id! }, select: { invoiceNumber: true } })
        expect(view.reference).toBe(invoiceNumber)
        const d = standardInvoiceData(view)
        expect(d.title).toBe("CREDIT NOTE")
        expect(d.labels).toMatchObject({ number: "Credit Note#", ref: "Invoice#" })
        expect(d.isSalesDoc).toBe(true) // no balance due or payment rows
        expect(d.totals.total).toBe(Number(saved.total))
        expect(d.lines[0]).toMatchObject({ name: "Overcharge", amount: 200 })
        expect((await renderInvoicePdf(view, "CLASSIC")).subarray(0, 4).toString()).toBe("%PDF")

        // Another business's note isn't found
        const other = await createTestTenant({ country: "IN", currency: "INR" })
        expect(await creditNoteAsInvoiceView(other.tenant.id, id)).toBeNull()

        const res = await creditNotePdf(new Request("http://x"), { params: Promise.resolve({ id }) })
        expect(res.status).toBe(200)
        expect(res.headers.get("Content-Disposition")).toContain(`Credit-Note-${saved.creditNoteNumber}`)
        expect((await creditNotePdf(new Request("http://x"), { params: Promise.resolve({ id: "not-a-uuid" }) })).status).toBe(404)

        // The test customer has no email address: the user is told so
        expect(await sendCreditNoteEmail(id)).toMatchObject({ success: false, error: "The customer has no email address" })
        const clerk = await addUser(tenant.id, "USER")
        actAs(clerk)
        expect((await sendCreditNoteEmail(id)).success).toBe(false)
        actAs(user)
        unwrap(await voidCreditNote(id))
        expect(await sendCreditNoteEmail(id)).toMatchObject({ success: false, error: "A void credit note can't be emailed" })
    })
})
