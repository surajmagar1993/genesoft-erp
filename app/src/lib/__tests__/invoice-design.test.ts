import { describe, expect, it } from "vitest"
import {
    accentShades,
    contrastOnWhite,
    DEFAULT_INVOICE_DESIGN,
    invoiceDesignProblem,
    MIN_ACCENT_CONTRAST,
    mixHex,
    parseInvoiceDesign,
} from "@/lib/invoice-design"
import { mapPrismaInvoiceToDB, type InvoiceWithRelations } from "@/lib/invoice-mapper"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"

const LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWN4Xy/1HxkzkC4AAGEXKHFX160TAAAAAElFTkSuQmCC"

const invoice = (settings: Record<string, unknown>) =>
    ({
        id: "inv-1",
        tenantId: "t1",
        contactId: "c1",
        invoiceNumber: "INV-1",
        type: "TAX_INVOICE",
        status: "SENT",
        invoiceDate: new Date("2026-10-01T10:00:00Z"),
        currencyCode: "GBP",
        subtotal: 1000,
        taxAmount: 200,
        total: 1200,
        billTo: { name: "Customer" },
        items: [{ id: "i1", invoiceId: "inv-1", description: "Service", quantity: 1, unitPrice: 1000, vatRate: 20, vatAmount: 200 }],
        tenant: { id: "t1", name: "Seller Co", countryCode: "GB", settings, logoUrl: LOGO },
    }) as unknown as InvoiceWithRelations

describe("invoice design", () => {
    it("missing or malformed values fall back to the defaults", () => {
        expect(parseInvoiceDesign(undefined)).toEqual(DEFAULT_INVOICE_DESIGN)
        const d = parseInvoiceDesign({ accentColor: "red", show: { logo: "no", notes: false, extra: true }, title: 5, footer: "  Thanks  " })
        expect(d.accentColor).toBeNull()
        expect(d.show.logo).toBe(true)
        expect(d.show.notes).toBe(false)
        expect("extra" in d.show).toBe(false)
        expect(d.title).toBe("")
        expect(d.footer).toBe("Thanks")
    })

    it("rejects colours too light to read on white, and over-long text", () => {
        expect(invoiceDesignProblem({ accentColor: "#ffff00" })).toMatch(/too light/)
        expect(invoiceDesignProblem({ accentColor: "#12345" })).toMatch(/#RRGGBB/)
        expect(invoiceDesignProblem({ footer: "x".repeat(301) })).toMatch(/Footer/)
        expect(invoiceDesignProblem({ accentColor: "#4f46e5", footer: "Thanks" })).toBeNull()
        // a saved light colour is ignored rather than printed
        expect(parseInvoiceDesign({ accentColor: "#ffff00" }).accentColor).toBeNull()
    })

    it("preset colours on the Templates page pass the contrast check", () => {
        for (const c of ["#4f46e5", "#1d4ed8", "#0f766e", "#15803d", "#b91c1c", "#c2410c", "#7e22ce", "#1e293b"]) {
            expect(contrastOnWhite(c)).toBeGreaterThanOrEqual(MIN_ACCENT_CONTRAST)
        }
    })

    it("mixes colours", () => {
        expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080")
        expect(accentShades("#4f46e5").accent).toBe("#4f46e5")
        expect(accentShades("#4f46e5").tint).toMatch(/^#[0-9a-f]{6}$/)
    })

    it("the invoice carries the design and only the bank details and printed IDs from settings", () => {
        const db = mapPrismaInvoiceToDB(invoice({
            invoice_design: { title: "Invoice", accentColor: "#b91c1c" },
            bank_details: { bank_name: "Bank", account_number: "123" },
            team: { invites: [{ token: "secret" }] },
            whatsapp: { accessToken: "sealed" },
        }))
        expect(db.invoice_title).toBe("Invoice")
        expect(db.design?.accentColor).toBe("#b91c1c")
        expect(db.tenants?.settings).toEqual({ bank_details: { bank_name: "Bank", account_number: "123" }, legal_ids: null })
    })

    it("the PDF leaves the logo out when the business hides it", async () => {
        const shown = await renderInvoicePdf(mapPrismaInvoiceToDB(invoice({ invoice_design: { accentColor: "#0f766e", footer: "Thanks" } })))
        const hidden = await renderInvoicePdf(mapPrismaInvoiceToDB(invoice({ invoice_design: { show: { logo: false } } })))
        // The "Powered by" Genesoft mark is always there; the business logo only when shown
        const images = (pdf: Buffer) => pdf.toString("latin1").split("/Subtype /Image").length - 1
        expect(images(hidden)).toBeGreaterThan(0)
        expect(images(shown)).toBeGreaterThan(images(hidden))
    }, 30000)
})
