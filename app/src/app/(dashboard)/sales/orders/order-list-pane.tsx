"use client"

import type { SalesOrderDB } from "@/app/actions/sales/orders"
import { confirmOrders, deleteOrders } from "@/app/actions/sales/orders"
import { DocumentListPane, type DocRow } from "@/components/documents/document-list-pane"
import { formatDocDate, formatMoney } from "../invoices/invoice-status"
import { ORDER_STATUS, daysLate } from "./order-status"
import { ORDER_VIEWS } from "./order-list-data"

interface Props {
    orders: SalesOrderDB[]
    total: number
    page: number
    pageSize: number
    selectedId?: string
}

/** The sales order list down the left side; picking one opens it beside the list */
export function OrderListPane({ orders, total, page, pageSize, selectedId }: Props) {
    const rows: DocRow[] = orders.map((o) => {
        const status = ORDER_STATUS[o.status] ?? ORDER_STATUS.DRAFT
        const late = daysLate(o.expected_date, o.status)
        return {
            id: o.id,
            title: o.customer_name,
            amount: formatMoney(Number(o.total || 0), o.currency_code),
            subtitle: `${o.order_number} · ${formatDocDate(o.order_date)}`,
            status,
            note: late ? { text: `Expected ${late} day${late === 1 ? "" : "s"} ago`, tone: "warning" } : undefined,
            csv: {
                "Order #": o.order_number,
                Date: o.order_date?.slice(0, 10) ?? "",
                "Expected date": o.expected_date?.slice(0, 10) ?? "",
                Customer: o.customer_name,
                Status: status.label,
                Currency: o.currency_code,
                Total: Number(o.total || 0),
            },
        }
    })

    return (
        <DocumentListPane
            title="Sales orders"
            itemLabel="Order"
            basePath="/sales/orders"
            rows={rows}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={[...ORDER_VIEWS]}
            searchLabel="Search sales orders"
            searchPlaceholder="Search number or customer"
            newHref="/sales/orders/new"
            csvName="sales-orders"
            bulkActions={[
                { key: "confirm", label: "Mark as confirmed", doneLabel: "confirmed", run: confirmOrders },
                { key: "delete", label: "Delete", doneLabel: "deleted", run: deleteOrders, confirm: "The selected orders are deleted for good. An order that was invoiced or delivered is kept.", destructive: true },
            ]}
        />
    )
}
