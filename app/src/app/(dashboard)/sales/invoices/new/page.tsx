"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { InvoiceForm, InvoiceFormData, type InvoiceTaxRegime } from "@/components/sales/invoice-form"
import { getInvoiceTaxRegime } from "@/app/actions/sales/tax"
import { createInvoice, getNextInvoiceNumber, sendInvoiceEmail } from "@/app/actions/sales/invoices"
import { getContactById, getContacts, type Contact } from "@/app/actions/crm/contacts"
import { getProductsForDocuments, type DocumentProduct } from "@/app/actions/sales/products"
import { toast } from "sonner"
import { isUuid } from "@/lib/utils"
import { computeLineItemGst, getSupplyTypeForRegime } from "@/lib/gst-engine"

export default function NewInvoicePage() {
    return <><title>New invoice | Genesoft ERP</title><NewInvoiceFormWrapper /></>
}

function NewInvoiceFormWrapper() {
    const router = useRouter()
    // From a customer's page: "New transaction → Invoice"
    const params = useSearchParams()
    const presetContactId = params.get("customerId") || undefined
    // From Units on rent: "Sell to customer" (the item and the unit's serial)
    const presetProductId = params.get("productId")
    const presetLine = presetProductId ? { productId: presetProductId, serial: params.get("serial") || "" } : undefined
    const [regime, setRegime] = useState<InvoiceTaxRegime | null>(null)
    useEffect(() => { getInvoiceTaxRegime().then(setRegime) }, [])
    const [nextInvoiceNum, setNextInvoiceNum] = useState<string>("")
    const [contacts, setContacts] = useState<Contact[] | undefined>(undefined)
    const [products, setProducts] = useState<DocumentProduct[]>([])
    useEffect(() => { getProductsForDocuments().then(setProducts).catch(() => setProducts([])) }, [])

    useEffect(() => {
        getNextInvoiceNumber().then(setNextInvoiceNum)
        getContacts(1, 500)
            .then(async (res) => {
                // The customer from "New transaction" may be beyond the first 500: add them
                const missing = presetContactId && isUuid(presetContactId) && !res.data.some((c) => c.id === presetContactId) ? await getContactById(presetContactId) : null
                setContacts(missing ? [missing, ...res.data] : res.data)
            })
            .catch(() => setContacts([]))
    }, [presetContactId])

    const handleSave = async (data: InvoiceFormData, opts: { send: boolean }) => {
        if (!data.contactId) {
            toast.error("Choose a customer for this invoice.")
            return false
        }
        const supplyType = getSupplyTypeForRegime(regime?.mode ?? "IN_GST", data.supplierState, data.placeOfSupply)

        const { id: newId, error } = await createInvoice({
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
            contact_id: data.contactId,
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

        if (error || !newId) {
            toast.error(error || "The invoice couldn't be saved.")
            return false
        }
        if (opts.send) {
            const sent = await sendInvoiceEmail(newId).catch(() => ({ error: "the email couldn't be sent. Try Send on the invoice." }))
            if (sent.error) toast.error(`Saved, but not sent: ${sent.error}`)
            else toast.success("Invoice saved and sent")
        }
        router.push(`/sales/invoices/${newId}`)
        return true
    }

    return regime ? <InvoiceForm products={products} onSave={handleSave} nextInvoiceNumber={nextInvoiceNum} contacts={contacts} regime={regime} presetContactId={presetContactId} presetLine={presetLine} /> : <div className="p-8 text-sm text-muted-foreground">Loading…</div>
}
