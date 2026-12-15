"use client"

import { parsePaymentTerms, termsForDates } from "@/lib/payment-terms"
import { useState, useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import { InvoiceForm, InvoiceFormData, type InvoiceTaxRegime } from "@/components/sales/invoice-form"
import { getInvoiceTaxRegime } from "@/app/actions/sales/tax"
import { updateInvoice, sendInvoiceEmail, InvoiceDB } from "@/app/actions/sales/invoices"
import { getContacts, type Contact } from "@/app/actions/crm/contacts"
import { getProductsForDocuments, type DocumentProduct } from "@/app/actions/sales/products"
import { toast } from "sonner"
import { computeLineItemGst, getSupplyTypeForRegime, GstRate } from "@/lib/gst-engine"

interface Props {
    invoice: InvoiceDB
}

export default function EditInvoiceClient({ invoice }: Props) {
    const router = useRouter()
    const [regime, setRegime] = useState<InvoiceTaxRegime | null>(null)
    useEffect(() => { getInvoiceTaxRegime().then(setRegime) }, [])
    const [contacts, setContacts] = useState<Contact[] | undefined>(undefined)
    const [products, setProducts] = useState<DocumentProduct[]>([])
    useEffect(() => { getProductsForDocuments().then(setProducts).catch(() => setProducts([])) }, [])

    useEffect(() => {
        getContacts(1, 500).then((res) => setContacts(res.data)).catch(() => setContacts([]))
    }, [])

    // Adapt snake_case DB record → camelCase form data
    // Memoised: a new object each render would reset the form when contacts/products finish loading
    const initialData = useMemo<InvoiceFormData>(() => ({
        id: invoice.id,
        type: invoice.type === "PROFORMA" ? "PROFORMA" : "TAX_INVOICE",
        contactId: invoice.contact_id,
        invoiceNumber: invoice.invoice_number,
        customerName: invoice.customer_name,
        customerEmail: invoice.customer_email,
        invoiceDate: invoice.invoice_date.slice(0, 10),
        validUntil: invoice.valid_until?.slice(0, 10) ?? "",
        paymentTerms: termsForDates(invoice.invoice_date.slice(0, 10), invoice.valid_until?.slice(0, 10) ?? "", parsePaymentTerms(invoice.payment_terms_code)),
        reference: invoice.reference,
        salespersonId: invoice.salesperson_id ?? undefined,
        quotationNumber: invoice.quotation_number ?? "",
        status: invoice.status,
        discount: invoice.discount,
        discountType: invoice.discount_type,
        notes: invoice.notes,
        termsAndConditions: invoice.terms_and_conditions,
        declaration: invoice.declaration,
        signatoryName: invoice.signatory_name,
        signatoryDesignation: invoice.signatory_designation,
        signatureUrl: invoice.signature_url ?? "",
        // GST header
        supplierGstin: invoice.supplier_gstin ?? "",
        customerGstin: invoice.customer_gstin ?? "",
        supplierState: invoice.supplier_state ?? "",
        placeOfSupply: invoice.place_of_supply ?? "",
        isTaxExempt: Boolean(invoice.is_tax_exempt),
        taxExemptionReason: invoice.tax_exemption_reason ?? "",
        taxExemptionCertificate: invoice.tax_exemption_certificate ?? "",
        lineItems: (invoice.invoice_line_items ?? []).map((li) => ({
            id: li.id,
            productId: li.product_id ?? null,
            productName: li.product_name,
            // The mapper prints the serials under the line; the form keeps them apart
            description: li.serial_numbers?.length ? li.description.replace(/\n?S\/N: [^\n]*$/, "") : li.description,
            serialNumbers: li.serial_numbers ?? [],
            qty: li.qty,
            unitPrice: li.unit_price,
            gstRate: (li.tax_percent ?? 18) as GstRate,
            hsnSac: li.hsn_sac ?? "",
            discount: li.discount || 0,
            discountType: li.discount_type ?? "PERCENT",
        })),
    }), [invoice])

    const handleSave = async (data: InvoiceFormData, opts: { send: boolean }) => {
        const supplyType = getSupplyTypeForRegime(regime?.mode ?? "IN_GST", data.supplierState, data.placeOfSupply)

        const { error } = await updateInvoice({
            id: invoice.id,
            invoice_number: data.invoiceNumber,
            type: data.type || "TAX_INVOICE",
            customer_name: data.customerName,
            customer_email: data.customerEmail,
            invoice_date: data.invoiceDate,
            valid_until: data.validUntil,
            payment_terms: data.paymentTerms,
            salesperson_id: data.salespersonId || null,
            reference: data.reference,
            quotation_number: data.quotationNumber,
            status: data.status,
            discount: data.discount,
            discount_type: data.discountType,
            notes: data.notes,
            terms_and_conditions: data.termsAndConditions,
            declaration: data.declaration,
            signatory_name: data.signatoryName,
            signatory_designation: data.signatoryDesignation,
            signature_url: data.signatureUrl,
            // GST header
            supplier_gstin: data.supplierGstin,
            customer_gstin: data.customerGstin,
            supplier_state: data.supplierState,
            place_of_supply: data.placeOfSupply,
            supply_type: supplyType,
            contact_id: data.contactId || invoice.contact_id,
            is_tax_exempt: data.isTaxExempt,
            tax_exemption_reason: data.taxExemptionReason,
            tax_exemption_certificate: data.taxExemptionCertificate,
            line_items: data.lineItems.map((li) => {
                const effectiveRate = data.isTaxExempt ? 0 : li.gstRate
                const gst = computeLineItemGst(li.qty, li.unitPrice, effectiveRate, supplyType)
                return {
                    product_id: li.productId || null,
                    serial_numbers: li.serialNumbers ?? [],
                    product_name: li.productName,
                    description: li.description,
                    qty: li.qty,
                    unit_price: li.unitPrice,
                    tax_percent: li.gstRate,
                    discount: li.discount || 0,
                    discount_type: li.discountType || "PERCENT",
                    hsn_sac: li.hsnSac,
                    cgst_percent: gst.cgstPercent,
                    sgst_percent: gst.sgstPercent,
                    igst_percent: gst.igstPercent,
                    cgst_amount: gst.cgstAmount,
                    sgst_amount: gst.sgstAmount,
                    igst_amount: gst.igstAmount,
                }
            }),
        })

        if (error) {
            toast.error(error)
            return false
        }
        if (opts.send) {
            const sent = await sendInvoiceEmail(invoice.id).catch(() => ({ error: "the email couldn't be sent. Try Send on the invoice." }))
            if (sent.error) toast.error(`Saved, but not sent: ${sent.error}`)
            else toast.success("Invoice saved and sent")
        }
        router.push(`/sales/invoices/${invoice.id}`)
        return true
    }

    return regime ? <InvoiceForm initialData={initialData} products={products} onSave={handleSave} contacts={contacts} regime={regime} /> : <div className="p-8 text-sm text-muted-foreground">Loading…</div>
}
