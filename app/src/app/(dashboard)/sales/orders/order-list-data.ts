import { getOrders, type SalesOrderStatus } from "@/app/actions/sales/orders"
import type { ListParams } from "../invoices/invoice-list-data"

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

const STATUSES = ["DRAFT", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"] as const

/** Saved views in the list's title (?view=) */
export const ORDER_VIEWS = [
    { key: "all", label: "All sales orders" },
    { key: "draft", label: "Drafts" },
    { key: "confirmed", label: "Confirmed" },
    { key: "processing", label: "Processing" },
    { key: "shipped", label: "Shipped" },
    { key: "delivered", label: "Delivered" },
    { key: "cancelled", label: "Cancelled" },
] as const

/** The left-hand list for both order pages, from the URL's view and search; also the query to keep on links */
export async function loadOrderList(params: ListParams) {
    const view = one(params.view)
    // ?status= still works for older links; anything that isn't a known status is ignored (not sent to the database)
    const wanted = (one(params.status) || (view && view !== "all" ? view : "")).toUpperCase()
    const status = (STATUSES as readonly string[]).includes(wanted) ? (wanted as SalesOrderStatus) : undefined
    const search = one(params.search)
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const { data, total } = await getOrders(page, pageSize, { status, search })
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { orders: data, total, page, pageSize, query }
}
