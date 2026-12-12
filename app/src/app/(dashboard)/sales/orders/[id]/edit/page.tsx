"use client"
import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"

import { OrderForm, OrderFormData } from "@/components/sales/order-form"
import { getOrderById, updateOrder, sendOrderEmail } from "@/app/actions/sales/orders"

export default function EditOrderPage() {
    const params = useParams()
    const router = useRouter()
    const id = params.id as string
    const [initialData, setInitialData] = useState<OrderFormData | null>(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        const fetchOrder = async () => {
            const data = await getOrderById(id)
            if (!data) {
                toast.error("Sales order not found")
                router.push("/sales/orders")
                return
            }

            setInitialData({
                id: data.id,
                orderNumber: data.order_number,
                customerName: data.customer_name,
                customerEmail: data.customer_email,
                orderDate: data.order_date,
                expectedDate: data.expected_date || "",
                reference: data.reference || "",
                status: data.status,
                lineItems: data.sales_order_items?.map((li) => ({
                    id: li.id,
                    productName: li.product_name,
                    description: li.description || "",
                    qty: li.qty,
                    unitPrice: li.unit_price,
                    taxPercent: li.tax_percent,
                    discount: Number(li.discount || 0),
                    discountType: li.discount_type === "FIXED" ? "FIXED" as const : "PERCENT" as const,
                })) || [],
                notes: data.notes || "",
                termsAndConditions: data.terms_and_conditions || "",
                discount: Number(data.discount),
                discountType: data.discount_type,
                contactId: data.contact_id,
                salespersonId: data.salesperson_id ?? undefined,
            })
            setLoading(false)
        }

        fetchOrder()
    }, [id, router])

    const handleSave = async (data: OrderFormData, opts: { send: boolean }) => {
        const { id: _id, ...rest } = data
        const { error } = await updateOrder({
            id: id,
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
            toast.success("Sales order updated")
            if (opts.send && id) {
                const sent = await sendOrderEmail(id).catch(() => ({ success: false as const, error: "the email couldn't be sent. Try Send on the document." }))
                if (sent.success) toast.success(`Sales order emailed to ${sent.data.to}`)
                else toast.error(`Saved, but not sent: ${sent.error}`)
            }
            router.push(`/sales/orders/${id}`)
            return true
        }
    }

    if (loading) {
        return (
            <div className="flex h-[50vh] flex-col justify-center items-center">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                <p className="mt-4 text-sm text-muted-foreground animate-pulse">Loading order details...</p>
            </div>
        )
    }

    return <><title>Edit sales order | Genesoft ERP</title><OrderForm initialData={initialData} onSave={handleSave} /></>
}
