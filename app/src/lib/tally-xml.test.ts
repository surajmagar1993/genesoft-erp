import { describe, expect, it } from "vitest"
import { ledgerNames, tallyGroupFor, tallyMastersXml, tallyVouchersXml, voucherTypeFor, xmlText } from "@/lib/tally-xml"

describe("Tally XML", () => {
    it("gives every ledger a name Tally accepts, the same in every export", () => {
        const names = ledgerNames(
            [{ id: "a1", code: "1110", name: "Cash" }, { id: "a2", code: "4100", name: "Sales" }, { id: "a3", code: "4200", name: "sales " }],
            [{ id: "c1", name: "Acme" }, { id: "3f9c2a7b-1", name: "acme" }, { id: "77aa0011-2", name: "Sales" }, { id: "0b1c2d3e-4", name: "Profit & Loss A/c" }, { id: "c5", name: "  " }],
        )
        expect([...names.values()]).toEqual(["Cash", "Sales", "sales (4200)", "Acme", "acme (3f9c2a)", "Sales (77aa00)", "Profit & Loss A/c (0b1c2d)", "Customer"])
    })

    it("picks the voucher type from the document, else from cash and bank lines", () => {
        const bank = { ledger: "Bank", cashOrBank: true }
        expect(voucherTypeFor("INVOICE", "inv1", [])).toBe("Sales")
        expect(voucherTypeFor("INVOICE", "credit-note:x", [])).toBe("Credit Note")
        expect(voucherTypeFor("BILL", "vendor-credit:x", [])).toBe("Debit Note")
        // An invoice saved as a credit note credits the customer; a bill that debits the supplier is a debit note
        expect(voucherTypeFor("INVOICE", "inv2", [{ ledger: "Acme", amount: -590, party: true }, { ledger: "Sales Returns", amount: 590 }])).toBe("Credit Note")
        expect(voucherTypeFor("BILL", "b2", [{ ledger: "Supplier", amount: 100, party: true }, { ledger: "Purchases", amount: -100 }])).toBe("Debit Note")
        expect(tallyGroupFor("LIABILITY", "BANK_OD")).toBe("Bank OD A/c")
        expect(voucherTypeFor("PAYMENT", "p", [{ ...bank, amount: 100 }, { ledger: "Acme", amount: -100 }])).toBe("Receipt")
        expect(voucherTypeFor("EXPENSE", "e", [{ ...bank, amount: -50 }, { ledger: "Rent", amount: 50 }])).toBe("Payment")
        expect(voucherTypeFor("MANUAL", null, [{ ...bank, amount: -50 }, { ledger: "Cash", cashOrBank: true, amount: 50 }])).toBe("Contra")
        expect(voucherTypeFor("PAYROLL", "x", [{ ledger: "Salaries", amount: 50 }, { ledger: "Payable", amount: -50 }])).toBe("Journal")
        expect(tallyGroupFor("ASSET", "AR")).toBe("Sundry Debtors")
        expect(tallyGroupFor("EXPENSE", null)).toBe("Indirect Expenses")
    })

    it("writes debits negative and escapes text", () => {
        expect(xmlText(`A & B <"x">\u0001`)).toBe("A &amp; B &lt;&quot;x&quot;&gt;")
        const masters = tallyMastersXml([{ name: "R&D Ltd", parent: "Sundry Debtors", opening: 1950, billWise: true, bills: [{ name: "INV-1", date: "2026-03-15", amount: 1950 }] }])
        expect(masters).toContain(`<LEDGER NAME="R&amp;D Ltd" ACTION="Create">`)
        expect(masters).toContain("<OPENINGBALANCE>-1950.00</OPENINGBALANCE>")
        expect(masters).toContain("<BILLALLOCATIONS.LIST><NAME>INV-1</NAME><BILLDATE>20260315</BILLDATE><OPENINGBALANCE>-1950.00</OPENINGBALANCE></BILLALLOCATIONS.LIST>")
        const vouchers = tallyVouchersXml([{
            remoteId: "genesoft-PAYMENT-p1", type: "Receipt", date: "2026-10-05", number: "INV-1", narration: "Payment",
            entries: [{ ledger: "Bank", amount: 100, cashOrBank: true }, { ledger: "R&D Ltd", amount: -100, party: true, bill: { type: "Agst Ref", name: "INV-1" } }],
        }])
        // Party first, credit positive with its bill
        expect(vouchers).toMatch(/<LEDGERNAME>R&amp;D Ltd<\/LEDGERNAME><ISDEEMEDPOSITIVE>No<\/ISDEEMEDPOSITIVE><ISPARTYLEDGER>Yes<\/ISPARTYLEDGER><AMOUNT>100.00<\/AMOUNT><BILLALLOCATIONS.LIST><NAME>INV-1<\/NAME><BILLTYPE>Agst Ref<\/BILLTYPE><AMOUNT>100.00<\/AMOUNT>.*<LEDGERNAME>Bank<\/LEDGERNAME><ISDEEMEDPOSITIVE>Yes<\/ISDEEMEDPOSITIVE><ISPARTYLEDGER>No<\/ISPARTYLEDGER><AMOUNT>-100.00<\/AMOUNT>/)
        expect(vouchers).toContain("<DATE>20261005</DATE>")
    })
})
