import type { InvoiceDB, InvoiceTemplateId, TenantDB } from "@/app/actions/sales/invoices"
import type { InvoiceDesign } from "@/lib/invoice-design"
import { roundMoney } from "@/lib/gst-engine"

/** The business as the preview shows it: its own name, logo, address, tax ID and bank details */
export interface PreviewBusiness {
    tenant: TenantDB
    taxId: string
    state: string
}

/** The business's tax setup (from its country) */
export interface PreviewRegime {
    mode: "IN_GST" | "SINGLE"
    taxLabel: string
    taxIdLabel: string
    currency: string
    locale: string
    invoiceTitle: string
    defaultRate: number
    countryCode?: string
}

const LINES = [
    { name: "Sample product", description: "Line description as entered on the invoice", qty: 2, price: 1500, code: "SKU-1" },
    { name: "Sample service", description: "", qty: 1, price: 4000, code: "SKU-2" },
]

/** A sample invoice in the business's own country, currency and details, for the template preview */
export function buildSampleInvoice(business: PreviewBusiness, regime: PreviewRegime, design: InvoiceDesign, templateId: InvoiceTemplateId): InvoiceDB {
    const india = regime.mode === "IN_GST"
    const rate = regime.defaultRate
    const items = LINES.map((l, i) => {
        const taxable = l.qty * l.price
        const tax = roundMoney((taxable * rate) / 100)
        const half = roundMoney(tax / 2)
        return {
            id: `sample-${i}`,
            invoice_id: "sample",
            product_name: l.name,
            description: l.description,
            qty: l.qty,
            unit_price: l.price,
            tax_percent: rate,
            hsn_sac: india ? "" : l.code,
            cgst_percent: india ? rate / 2 : 0,
            sgst_percent: india ? rate / 2 : 0,
            igst_percent: 0,
            cgst_amount: india ? half : 0,
            sgst_amount: india ? tax - half : 0,
            igst_amount: 0,
            vat_percent: india ? 0 : rate,
            vat_amount: india ? 0 : tax,
            tenant_id: business.tenant.id,
        }
    })
    const subtotal = items.reduce((s, l) => s + l.qty * l.unit_price, 0)
    const tax = items.reduce((s, l) => s + l.cgst_amount + l.sgst_amount + l.vat_amount, 0)
    const today = new Date()
    return {
        id: "sample",
        invoice_number: "SAMPLE-0001",
        type: "TAX_INVOICE",
        customer_name: "Sample Customer",
        customer_email: "",
        customer_gstin: "",
        invoice_date: today.toISOString(),
        valid_until: new Date(today.getTime() + 15 * 86_400_000).toISOString(),
        reference: "",
        status: "DRAFT",
        discount: 0,
        discount_type: "FIXED",
        subtotal,
        tax_amount: tax,
        total: subtotal + tax,
        notes: design.defaultNotes || "Your default notes appear here.",
        terms_and_conditions: design.defaultTerms || "Your default terms appear here.",
        declaration: "We declare that this invoice shows the actual price of the goods or services described and that all particulars are true and correct.",
        signatory_name: "Authorized Representative",
        signatory_designation: "Authorized Signatory",
        signature_url: null,
        supplier_gstin: business.taxId,
        supplier_state: business.state,
        place_of_supply: india ? business.state : "",
        supply_type: india ? "intra" : "single",
        country_code: regime.countryCode,
        tax_mode: regime.mode,
        tax_label: regime.taxLabel,
        tax_id_label: regime.taxIdLabel,
        invoice_title: design.title || regime.invoiceTitle,
        locale: regime.locale,
        pdf_url: null,
        tenant_id: business.tenant.id,
        contact_id: "sample",
        currency_code: regime.currency,
        is_tax_exempt: false,
        created_at: today.toISOString(),
        updated_at: today.toISOString(),
        template_id: templateId,
        design,
        invoice_line_items: items,
        tenants: business.tenant,
    }
}
