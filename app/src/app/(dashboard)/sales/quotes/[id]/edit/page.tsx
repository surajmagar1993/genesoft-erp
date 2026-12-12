"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { QuoteForm, type QuoteFormData } from "@/components/sales/quote-form"
import { getQuoteById, updateQuote, sendQuoteEmail } from "@/app/actions/sales/quotes"
import { toast } from "sonner"

export default function EditQuotePage() {
    const params = useParams()
    const router = useRouter()
    const id = params.id as string
    
    const [initialData, setInitialData] = useState<QuoteFormData | null>(null)
    const [loading, setLoading] = useState(true)

    const fetchQuote = async () => {
        setLoading(true)
        try {
            const data = await getQuoteById(id)
            if (!data) {
                toast.error("Quote not found")
                router.push("/sales/quotes")
                return
            }
            
            // Map DB to Form
            setInitialData({
                id: data.id,
                quoteNumber: data.quote_number,
                customerName: data.customer_name,
                customerEmail: data.customer_email,
                contactId: data.contact_id,
                salespersonId: data.salesperson_id ?? undefined,
                quoteDate: data.quote_date,
                validUntil: data.valid_until || "",
                reference: data.reference || "",
                status: data.status,
                lineItems: data.quote_items?.map(li => ({
                    id: li.id,
                    productName: li.product_name,
                    description: li.description || "",
                    qty: Number(li.qty),
                    unitPrice: Number(li.unit_price),
                    taxPercent: Number(li.tax_percent),
                    discount: Number(li.discount || 0),
                    discountType: li.discount_type === "FIXED" ? "FIXED" as const : "PERCENT" as const,
                })) || [],
                notes: data.notes || "",
                termsAndConditions: data.terms_and_conditions || "",
                discount: Number(data.discount),
                discountType: data.discount_type,
            })
        } catch {
                    toast.error("Failed to fetch quote")
                } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        if (id) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data when the screen opens
            fetchQuote()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per quote id
    }, [id])

    const handleSave = async (data: QuoteFormData, opts: { send: boolean }) => {
        const { error } = await updateQuote({
            id: id,
            quote_number: data.quoteNumber,
            customer_name: data.customerName,
            contact_id: data.contactId,
            salesperson_id: data.salespersonId || null,
            customer_email: data.customerEmail,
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
            toast.success("Quote updated successfully")
            if (opts.send && id) {
                const sent = await sendQuoteEmail(id).catch(() => ({ success: false as const, error: "the email couldn't be sent. Try Send on the document." }))
                if (sent.success) toast.success(`Quotation emailed to ${sent.data.to}`)
                else toast.error(`Saved, but not sent: ${sent.error}`)
            }
            router.push(`/sales/quotes/${id}`)
            return true
        }
    }

    if (loading) {
        return <div className="p-8 text-center text-muted-foreground">Loading quotation...</div>
    }

    return (
        <div className="p-6">
            <title>Edit quote | Genesoft ERP</title>
            <QuoteForm initialData={initialData} onSave={handleSave} />
        </div>
    )
}
