import { getRentalCustomers } from "@/app/actions/rental-invoices"
import type { ListParams } from "../../invoices/invoice-list-data"

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

export const RENTAL_CUSTOMER_VIEWS = [
    { key: "all", label: "All rental customers" },
    { key: "on_rent", label: "With units on rent" },
    { key: "owing", label: "Owe on rentals" },
] as const

/** The left-hand list of rental customers, from the URL's view, search and page */
export async function loadRentalCustomerList(params: ListParams) {
    const view = one(params.view)
    const needle = (one(params.search) ?? "").trim().toLowerCase()
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const all = await getRentalCustomers()
    const rows = all.filter((c) =>
        (view !== "on_rent" || c.unitsOnRent > 0) && (view !== "owing" || c.due.length > 0) && (!needle || c.name.toLowerCase().includes(needle)))
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { customers: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize, query }
}
