import { getBills, type BillListFilters, type BillStatus } from "@/app/actions/finance/bills"
import type { ListParams } from "../../sales/invoices/invoice-list-data"

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** Saved views in the list's title (?view=) */
export const BILL_VIEWS = [
    { key: "all", label: "All bills" },
    { key: "draft", label: "Drafts" },
    { key: "unpaid", label: "Unpaid" },
    { key: "overdue", label: "Overdue" },
    { key: "paid", label: "Paid" },
    { key: "void", label: "Void" },
] as const

const VIEW_FILTER: Record<string, BillListFilters> = {
    draft: { statuses: ["DRAFT"] },
    unpaid: { statuses: ["OPEN", "PARTIALLY_PAID"] },
    overdue: { overdue: true },
    paid: { statuses: ["PAID"] },
    void: { statuses: ["VOID"] },
}

/** The left-hand list for both bill pages, from the URL's view and search; also the query to keep on links */
export async function loadBillList(params: ListParams) {
    const view = one(params.view) ?? ""
    // Unknown views are ignored (Object.hasOwn: "constructor" etc. aren't views)
    const filter = Object.hasOwn(VIEW_FILTER, view) ? VIEW_FILTER[view] : {}
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const { data, total } = await getBills(page, pageSize, { ...filter, search: one(params.search) })
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { bills: data, total, page, pageSize, query }
}

export type { BillStatus }
