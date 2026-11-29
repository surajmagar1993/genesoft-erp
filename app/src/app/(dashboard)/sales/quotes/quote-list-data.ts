import { getQuotes, type QuoteStatus } from "@/app/actions/sales/quotes"
import type { ListParams } from "../invoices/invoice-list-data"

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** Saved views in the list's title (?view=) */
export const QUOTE_VIEWS = [
    { key: "all", label: "All quotes" },
    { key: "draft", label: "Drafts" },
    { key: "sent", label: "Sent" },
    { key: "accepted", label: "Accepted" },
    { key: "rejected", label: "Declined" },
    { key: "expired", label: "Expired" },
] as const

/** The left-hand list for both quote pages, from the URL's view and search; also the query to keep on links */
export async function loadQuoteList(params: ListParams) {
    const view = one(params.view)
    // ?status= still works for older links
    const expired = !one(params.status) && view === "expired"
    // Anything that isn't a known status is ignored (not sent to the database)
    const wanted = (one(params.status) || (view && view !== "all" && !expired ? view : "")).toUpperCase()
    const status = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"].includes(wanted) ? (wanted as QuoteStatus) : undefined
    const search = one(params.search)
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const { data, total } = await getQuotes(page, pageSize, { status, expired, search })
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { quotes: data, total, page, pageSize, query }
}
