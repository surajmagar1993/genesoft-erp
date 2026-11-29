import { getContacts } from "@/app/actions/crm/contacts"
import type { ListParams } from "../../sales/invoices/invoice-list-data"

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** Saved views in the list's title (?view=) */
export const CUSTOMER_VIEWS = [
    { key: "all", label: "All customers" },
    { key: "business", label: "Businesses" },
    { key: "individual", label: "Individuals" },
    { key: "owing", label: "Owe you money" },
    { key: "credit", label: "In credit" },
] as const

/** The left-hand list for both customer pages, from the URL's view and search; also the query to keep on links */
export async function loadCustomerList(params: ListParams) {
    const view = one(params.view)
    // ?type= still works for older links (the Companies list redirects there), unless a view was picked
    const typeParam = view ? undefined : one(params.type)
    const type = view === "business" || typeParam === "COMPANY" ? "COMPANY" : view === "individual" || typeParam === "INDIVIDUAL" ? "INDIVIDUAL" : undefined
    const balance = view === "owing" ? "owing" : view === "credit" ? "credit" : undefined
    const search = one(params.search)
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const { data, total, currency } = await getContacts(page, pageSize, search, type, balance)
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { customers: data, total, page, pageSize, query, currency }
}
