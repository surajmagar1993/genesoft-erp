"use client"

import { useEffect, useMemo, useState } from "react"
import { QuoteForm, defaultQuoteForm, type QuoteFormData } from "@/components/sales/quote-form"
import { useRouter, useSearchParams } from "next/navigation"
import { createQuote, sendQuoteEmail } from "@/app/actions/sales/quotes"
import { getContactById } from "@/app/actions/crm/contacts"
import { toast } from "sonner"

export default function NewQuotePage() {
    const router = useRouter()
    const searchParams = useSearchParams()

    // From a customer's page ("New transaction → Quote"): that customer, once looked up
    const customerId = searchParams.get("customerId")
    const [preset, setPreset] = useState<{ contactId: string; customerName: string; customerEmail: string } | null>(null)
    useEffect(() => {
        if (!customerId) return
        void getContactById(customerId).then((c) => {
            if (c) setPreset({ contactId: c.id, customerName: c.display_name, customerEmail: c.email || "" })
        })
    }, [customerId])

    const initialData = useMemo(() => {
        if (preset) return { ...defaultQuoteForm, ...preset }
        const customer = searchParams.get("customer")
        const dealId = searchParams.get("dealId")

        if (customer || dealId) {
            return {
                ...defaultQuoteForm,
                customerName: customer || "",
                reference: dealId ? `Deal ID: ${dealId}` : "",
            }
        }
        return undefined
    }, [searchParams, preset])

    const handleSave = async (data: QuoteFormData, opts: { send: boolean }) => {
        const { id: newId, error } = await createQuote({
            quote_number: data.quoteNumber,
            customer_name: data.customerName,
            customer_email: data.customerEmail,
            contact_id: data.contactId,
            salesperson_id: data.salespersonId || null,
            quote_date: data.quoteDate,
            valid_until: data.validUntil,
            reference: data.reference,
            status: data.status,
            discount: data.discount,
            discount_type: data.discountType,
            notes: data.notes,
            terms_and_conditions: data.termsAndConditions,
            currency_code: "", // set on the server from the business's currency
            line_items: data.lineItems.map((li) => ({
                product_name: li.productName,
                description: li.description,
                qty: li.qty,
                unit_price: li.unitPrice,
                tax_percent: li.taxPercent,
                discount: li.discount || 0,
                discount_type: li.discountType || "PERCENT",
            }))
        })

        if (error) {
            toast.error(error)
            return false
        } else {
            toast.success("Quote created successfully")
            if (opts.send && newId) {
                const sent = await sendQuoteEmail(newId).catch(() => ({ success: false as const, error: "the email couldn't be sent. Try Send on the document." }))
                if (sent.success) toast.success(`Quotation emailed to ${sent.data.to}`)
                else toast.error(`Saved, but not sent: ${sent.error}`)
            }
            // Open the new quote beside the list
            router.push(newId ? `/sales/quotes/${newId}` : "/sales/quotes")
            return true
        }
    }

    return (
        <div className="p-6">
            <title>New quote | Genesoft ERP</title>
            <QuoteForm initialData={initialData} onSave={handleSave} />
        </div>
    )
}
