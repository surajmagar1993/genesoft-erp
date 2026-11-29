import { getProducts, type ProductListFilters } from "@/app/actions/sales/products"
import type { ListParams } from "../invoices/invoice-list-data"

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** Saved views in the list's title (?view=) */
export const PRODUCT_VIEWS = [
    { key: "all", label: "All items" },
    { key: "goods", label: "Goods" },
    { key: "services", label: "Services" },
    { key: "low", label: "Low on stock" },
    { key: "inactive", label: "Inactive" },
] as const

const VIEW_FILTER: Record<string, ProductListFilters> = {
    goods: { type: "PRODUCT" },
    services: { type: "SERVICE" },
    low: { stock: "low" },
    inactive: { active: false },
}

/** The left-hand list for both item pages, from the URL's view and search; also the query to keep on links */
export async function loadProductList(params: ListParams) {
    const view = one(params.view) ?? ""
    const filter = Object.hasOwn(VIEW_FILTER, view) ? VIEW_FILTER[view] : {}
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const { data, total } = await getProducts(page, pageSize, { ...filter, search: one(params.search) })
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { products: data, total, page, pageSize, query }
}
