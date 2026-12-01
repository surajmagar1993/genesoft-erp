import { writeFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { mapPrismaInvoiceToDB, paymentTermsLabel, type InvoiceWithRelations } from "@/lib/invoice-mapper"
import { standardInvoiceData } from "@/lib/invoice-standard"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"

// Made-up businesses and customers (never real ones)
const india = {
    id: "inv-in", tenantId: "t-in", contactId: "c-in", invoiceNumber: "INV-100", type: "TAX_INVOICE", status: "SENT",
    invoiceDate: new Date("2026-07-30T00:00:00Z"), dueDate: new Date("2026-08-19T00:00:00Z"),
    currencyCode: "INR", subtotal: 5000, taxAmount: 900, total: 5900, discount: 0, placeOfSupply: "Maharashtra",
    billTo: { name: "Sample Customer Pvt Ltd", gstin: "27AAAAA0000A1Z5", reference: "PO-7", quotationNumber: "QT-12" },
    items: [{
        id: "i1", invoiceId: "inv-in", description: "Desktop On Rent — Core i3 / 8GB RAM\nRent for July", hsnSacCode: "997315",
        quantity: 5, unitPrice: 1000, cgstRate: 9, cgstAmount: 450, sgstRate: 9, sgstAmount: 450, product: { unit: "No" },
    }],
    payments: [{ amount: 900 }],
    contact: {
        displayName: "Sample Customer Pvt Ltd", email: "", taxNumber: null,
        billingAddress: { street: "1st Floor, Sample Business Centre\nPhase 1", city: "Pune", state: "Maharashtra", zip: "411057", country: "India" },
        shippingAddress: { street: "Warehouse 4", city: "Pune", state: "Maharashtra", zip: "411001", country: "India" },
    },
    tenant: {
        id: "t-in", name: "Sample Seller Pvt Ltd", countryCode: "IN",
        address: { street: "Lane 1, Sample Park", city: "Pune", state: "Maharashtra", postalCode: "411032", country: "India" },
        settings: { gstin: "27BBBBB0000B1Z5", state: "Maharashtra", legal_ids: { msme_udyam: "UDYAM-MH-00-0000000", junk: "x" }, bank_details: { bank_name: "Sample Bank", account_name: "Sample Seller", account_number: "000111222", ifsc_code: "SMPL0000001" }, invites: [{ email: "secret@x" }] },
    },
} as unknown as InvoiceWithRelations

const saudi = {
    id: "inv-sa", tenantId: "t-sa", contactId: "c-sa", invoiceNumber: "TIS-INV-1", type: "TAX_INVOICE", status: "SENT",
    invoiceDate: new Date("2026-09-27T00:00:00Z"), currencyCode: "SAR", subtotal: 1380, taxAmount: 207, total: 1587, discount: 0,
    billTo: { name: "Sample Buyer Co شركة", reference: "4500000001" },
    items: [
        { id: "s1", invoiceId: "inv-sa", description: "Third Party Inspection Services — تقديم خدمات الفحص", quantity: 10, unitPrice: 138, vatRate: 15, vatAmount: 207, product: { unit: "Ea" } },
    ],
    contact: {
        displayName: "Sample Buyer Co", email: "", taxNumber: null, vatNumberKsa: "300000000000003", crNumber: "2050000000",
        billingAddress: { street: "Road 1", city: "Al Jubail", country: "Saudi Arabia", zip: "35729", buildingNo: "8048", district: "Eastern Region", additionalNo: "4750" },
    },
    tenant: {
        id: "t-sa", name: "Sample Inspections Est", countryCode: "SA", phone: "+966 10 000 0000", email: "info@example.com", website: "https://example.com",
        address: { street: "Al Amir Street", city: "Dammam", country: "Saudi Arabia", postalCode: "32241", buildingNo: "5484", district: "Eastern Region", additionalNo: "7361" },
        settings: { vat_number: "310000000000003", legal_ids: { cr_number: "2050000001", name_ar: "مؤسسة العينة للفحص", address_ar: "شارع الأمير\n\nالدمام " }, bank_details: { bank_name: "Sample National Bank", account_number: "SA0000000000000000000000" } },
    },
} as unknown as InvoiceWithRelations

describe("standard invoice layout", () => {
    it("payment terms come from the dates", () => {
        const d = (s: string) => new Date(s)
        expect(paymentTermsLabel(d("2026-07-30"), null)).toBe("Due on receipt")
        expect(paymentTermsLabel(d("2026-07-30"), d("2026-07-30"))).toBe("Due on receipt")
        expect(paymentTermsLabel(d("2026-07-01"), d("2026-07-31"))).toBe("Net 30")
        expect(paymentTermsLabel(d("2026-07-30"), d("2026-08-19"))).toBe("Custom")
        // Saved terms win while they still match the dates (31 Jul is both Net 30 and end of month)
        expect(paymentTermsLabel(d("2026-07-01"), d("2026-07-31"), "END_OF_MONTH")).toBe("Due end of month")
        expect(paymentTermsLabel(d("2026-07-01"), d("2026-08-05"), "END_OF_MONTH")).toBe("Custom")
    })

    it("India: addresses, saved tax per rate, balance due, HSN summary, Udyam", () => {
        const inv = mapPrismaInvoiceToDB(india)
        expect(inv.template_id).toBe("CLASSIC")
        // only the three registration keys reach the invoice (it goes to the browser)
        expect(inv.tenants?.settings).toEqual({ bank_details: expect.any(Object), legal_ids: { msme_udyam: "UDYAM-MH-00-0000000" } })
        const d = standardInvoiceData(inv)
        expect(d.isSaudi).toBe(false)
        expect(d.seller.udyam).toBe("UDYAM-MH-00-0000000")
        expect(d.buyer.addressLines).toEqual(["1st Floor, Sample Business Centre", "Phase 1", "Pune Maharashtra 411057", "India"])
        expect(d.buyer.shippingLines[0]).toBe("Warehouse 4")
        expect(d.lines[0]).toMatchObject({ name: "Desktop On Rent", unit: "No", amount: 5000, cgstAmount: 450, sgstAmount: 450 })
        expect(d.taxGroups).toEqual([{ label: "CGST9 (9%)", amount: 450 }, { label: "SGST9 (9%)", amount: 450 }])
        expect(d.totals).toMatchObject({ total: 5900, paid: 900, balanceDue: 5000 })
        expect(d.hsnRows).toEqual([expect.objectContaining({ hsn: "997315", taxable: 5000, totalTax: 900 })])
        expect(d.terms_label).toBe("Custom")
        expect(d.placeOfSupply).toBe("Maharashtra (27)")
        expect(d.words).toBe("Rupees Five Thousand Nine Hundred Only")
    })

    it("Saudi: bilingual layout data from the national address and IDs", () => {
        const inv = mapPrismaInvoiceToDB(saudi)
        const d = standardInvoiceData(inv)
        expect(d.isSaudi).toBe(true)
        expect(d.titleAr).toBe("فاتورة ضريبية")
        expect(d.seller).toMatchObject({ nameAr: "مؤسسة العينة للفحص", crNumber: "2050000001", taxId: "310000000000003" })
        expect(d.seller.addressArLines).toEqual(["شارع الأمير", "الدمام"]) // blank lines and spaces dropped
        expect(d.buyer).toMatchObject({ taxId: "300000000000003", crNumber: "2050000000" })
        expect(d.buyer.address).toMatchObject({ buildingNo: "8048", district: "Eastern Region", additionalNo: "4750" })
        expect(d.lines[0]).toMatchObject({ taxable: 1380, taxRate: 15, taxAmount: 207, totalWithTax: 1587, unit: "Ea" })
        expect(d.bankOneLine).toBe("Sample National Bank - IBAN # SA0000000000000000000000")
        expect(inv.zatca_tlv).toBeTruthy()
    })

    it("renders both PDFs (with the Arabic font)", async () => {
        const out = process.env.SAVE_PDF_DIR
        for (const [name, inv] of [["india", india], ["saudi", saudi]] as const) {
            const pdf = await renderInvoicePdf(mapPrismaInvoiceToDB(inv))
            expect(pdf.subarray(0, 4).toString()).toBe("%PDF")
            if (out) writeFileSync(path.join(out, `standard-${name}.pdf`), pdf)
        }
    }, 30_000)
})
