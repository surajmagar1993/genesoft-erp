import { getVendorCredits } from "@/app/actions/finance/vendor-credits"
import { unwrap } from "@/lib/action-result"
import type { ListParams } from "../../sales/invoices/invoice-list-data"

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** Saved views in the list's title (?view=) */
export const VENDOR_CREDIT_VIEWS = [
    { key: "all", label: "All vendor credits" },
    { key: "open", label: "Credit left" },
    { key: "closed", label: "Used or refunded" },
    { key: "void", label: "Void" },
] as const

export async function loadVendorCreditList(params: ListParams) {
    const view = one(params.view) ?? "all"
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const { data, total } = unwrap(await getVendorCredits(page, pageSize, { view, search: one(params.search) }))
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { credits: data, total, page, pageSize, query }
}
