"use client"
import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { OrderForm, OrderFormData, defaultOrderForm } from "@/components/sales/order-form"
import { getContactById } from "@/app/actions/crm/contacts"
import { createOrder, sendOrderEmail } from "@/app/actions/sales/orders"

export default function NewOrderPage() {
    const router = useRouter()
    // From a customer's page ("New transaction → Sales order"): that customer, once looked up
    const customerId = useSearchParams().get("customerId")
    const [preset, setPreset] = useState<OrderFormData | undefined>(undefined)
    useEffect(() => {
        if (!customerId) return
        void getContactById(customerId).then((c) => {
            if (c) setPreset({ ...defaultOrderForm, contactId: c.id, customerName: c.display_name, customerEmail: c.email || "" })
        })
    }, [customerId])

    const handleSave = async (data: OrderFormData, opts: { send: boolean }) => {
        const { id, ...rest } = data
        const { id: newId, error } = await createOrder({
            order_number: rest.orderNumber,
            customer_name: rest.customerName,
            customer_email: rest.customerEmail,
            order_date: rest.orderDate,
            expected_date: rest.expectedDate,
            reference: rest.reference,
            status: rest.status,
            discount: rest.discount,
            discount_type: rest.discountType,
            notes: rest.notes,
            terms_and_conditions: rest.termsAndConditions,
            contact_id: rest.contactId,
            salesperson_id: rest.salespersonId || null,
            quote_id: rest.quoteId,
            currency_code: "", // set on the server from the business's currency
            line_items: rest.lineItems.map(li => ({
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
            toast.success("Sales order created")
            if (opts.send && newId) {
                const sent = await sendOrderEmail(newId).catch(() => ({ success: false as const, error: "the email couldn't be sent. Try Send on the document." }))
                if (sent.success) toast.success(`Sales order emailed to ${sent.data.to}`)
                else toast.error(`Saved, but not sent: ${sent.error}`)
            }
            // Open the new order beside the list
            router.push(newId ? `/sales/orders/${newId}` : "/sales/orders")
            return true
        }
    }

    return <><title>New sales order | Genesoft ERP</title><OrderForm onSave={handleSave} initialData={preset} /></>
}
