import { execFileSync } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { mapPrismaInvoiceToDB, type InvoiceWithRelations } from "@/lib/invoice-mapper"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"
import { rentalLineDescription } from "@/lib/rental-period"

/**
 * A 40-line rental invoice with 20 serials a line (RENTAL_INVOICES_PLAN.md, long invoices): every
 * page after the first says which invoice it continues, the column headings repeat, no line is split
 * across pages and the totals stay together. Pages are read back with pdftotext (poppler-utils).
 */
const hasPdfToText = (() => {
    try {
        execFileSync("pdftotext", ["-v"], { stdio: "ignore" })
        return true
    } catch {
        return false
    }
})()

const LINES = 40
// Large amounts, so grouped figures (12,34,567.80) must still fit their columns
const RATE = 61728.39
const NET = 1234567.8
// Every other number, so the serials can't shorten to one range and each line is tall
const serial = (n: number, i: number) => `M${String(n).padStart(2, "0")}X${1001 + 2 * i}`
const serials = (n: number) => Array.from({ length: 20 }, (_, i) => ({ serialNumber: serial(n, i), assetCode: "" }))

function longInvoice(country: "IN" | "SA"): InvoiceWithRelations {
    const india = country === "IN"
    const items = Array.from({ length: LINES }, (_, i) => ({
        id: `l${i}`, invoiceId: "inv-long", quantity: 20, unitPrice: RATE, hsnSacCode: india ? "9973" : null,
        description: rentalLineDescription({ name: `Laptop model ${i + 1}`, from: "2026-12-01", to: "2026-12-31", units: serials(i + 1) }),
        ...(india ? { cgstRate: 9, cgstAmount: 111111.1, sgstRate: 9, sgstAmount: 111111.1 } : { vatRate: 15, vatAmount: 185185.17 }),
        product: { unit: "No" },
    }))
    const tax = (india ? 222222.2 : 185185.17) * LINES
    return {
        id: "inv-long", tenantId: "t", contactId: "c", invoiceNumber: "RNT-2026-27-0042", type: "TAX_INVOICE", kind: "RENTAL", status: "SENT",
        invoiceDate: new Date("2026-12-01T00:00:00Z"), dueDate: new Date("2026-12-16T00:00:00Z"),
        currencyCode: india ? "INR" : "SAR", subtotal: NET * LINES, taxAmount: tax, total: NET * LINES + tax, discount: 0,
        placeOfSupply: india ? "Maharashtra" : null, billTo: { name: "Sample Customer" }, items, payments: [],
        contact: { displayName: "Sample Customer", email: "", taxNumber: null, billingAddress: { street: "Road 1", city: india ? "Pune" : "Dammam", country: india ? "India" : "Saudi Arabia" } },
        tenant: {
            id: "t", name: "Sample Rentals", countryCode: country,
            address: { street: "Lane 1", city: india ? "Pune" : "Dammam", country: india ? "India" : "Saudi Arabia" },
            settings: india ? { gstin: "27BBBBB0000B1Z5", state: "Maharashtra", bank_details: { bank_name: "Sample Bank", account_number: "000111222" } } : { vat_number: "310000000000003" },
        },
    } as unknown as InvoiceWithRelations
}

async function pages(inv: InvoiceWithRelations, template: string): Promise<string[]> {
    const pdf = await renderInvoicePdf(mapPrismaInvoiceToDB(inv), template)
    const dir = process.env.PDF_OUT ?? mkdtempSync(path.join(tmpdir(), "long-pdf-"))
    const file = path.join(dir, `long-${template.toLowerCase()}-${inv.tenant?.countryCode}.pdf`)
    writeFileSync(file, pdf)
    return execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" }).split("\f").filter((p) => p.trim())
}

const CASES: { name: string; country: "IN" | "SA"; template: string; heading: RegExp; totals: RegExp[] }[] = [
    { name: "Standard, India", country: "IN", template: "CLASSIC", heading: /Item & Description/, totals: [/Sub Total/, /Balance Due/, /Total In Words/] },
    { name: "Standard, Saudi Arabia", country: "SA", template: "CLASSIC", heading: /Nature of goods/, totals: [/Total \(Excluding VAT\)/, /Total VAT/] },
    { name: "Modern", country: "IN", template: "MODERN", heading: /Description/, totals: [/Subtotal|Sub Total/, /Grand Total|Total/] },
]

describe.skipIf(!hasPdfToText)("long invoices across pages", () => {
    for (const c of CASES) {
        it(c.name, async () => {
            const p = await pages(longInvoice(c.country), c.template)
            expect(p.length).toBeGreaterThan(2)
            p.slice(1).forEach((page, i) => {
                expect(page, `page ${i + 2} names the invoice`).toMatch(/RNT-2026-27-0042 \(continued\)/)
                expect(page, `page ${i + 2} has its page number`).toMatch(new RegExp(`Page ${i + 2} of ${p.length}`))
            })
            // Headings on every page the items run onto
            const withItems = p.filter((page) => /M\d\dX10\d\d/.test(page))
            for (const page of withItems) expect(page).toMatch(c.heading)
            // Each line whole on one page: its name, period and full serial range together
            for (let n = 1; n <= LINES; n++) {
                const name = `Laptop model ${n}`
                const where = p.findIndex((page) => new RegExp(`${name}(?!\\d)`).test(page))
                expect(where, `${name} printed`).toBeGreaterThanOrEqual(0)
                for (const i of [0, 19]) expect(p[where], `${name}'s serials on its page`).toContain(serial(n, i))
            }
            // Grouped amounts stay on one line in their cells
            expect(p.join("\n")).toContain(c.country === "IN" ? "12,34,567.80" : "1,234,567.80")
            // Totals together on the last page
            for (const t of c.totals) expect(p.at(-1)).toMatch(t)
        }, 60_000)
    }
})
