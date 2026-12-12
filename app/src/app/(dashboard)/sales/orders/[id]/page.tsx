import { notFound } from "next/navigation"
import { isUuid } from "@/lib/utils"
import { getOrderInvoice, getOrderView } from "@/app/actions/sales/orders"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../invoices/invoice-list-data"
import { OrderListPane } from "../order-list-pane"
import { loadOrderList } from "../order-list-data"
import OrderDetailsClient from "./order-details-client"

export const metadata = { title: "Sales order | Genesoft ERP" }

export const dynamic = "force-dynamic"

interface Props {
    params: Promise<{ id: string }>
    searchParams: Promise<ListParams>
}

/** One sales order, opened beside the order list */
export default async function OrderDetailPage({ params, searchParams }: Props) {
    const { id } = await params
    if (!isUuid(id)) notFound()
    const [order, invoice, list] = await Promise.all([getOrderView(id), getOrderInvoice(id), loadOrderList(await searchParams)])
    if (!order) notFound()
    return (
        <DocumentWorkspace listLabel="Sales order list" hasSelection list={<OrderListPane {...list} selectedId={id} />}>
            <OrderDetailsClient key={id} order={order} invoice={invoice} listQuery={list.query} />
        </DocumentWorkspace>
    )
}
