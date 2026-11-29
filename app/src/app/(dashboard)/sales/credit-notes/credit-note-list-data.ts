import { getCreditNotes, type CreditNoteListFilters } from "@/app/actions/sales/credit-notes"
import type { ListParams } from "../invoices/invoice-list-data"

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** Saved views in the list's title (?view=) */
export const CREDIT_NOTE_VIEWS = [
    { key: "all", label: "All credit notes" },
    { key: "open", label: "Credit left" },
    { key: "closed", label: "Used or refunded" },
    { key: "void", label: "Void" },
] as const

const VIEW_FILTER: Record<string, CreditNoteListFilters> = {
    open: { open: true },
    closed: { statuses: ["APPLIED", "REFUNDED"] },
    void: { statuses: ["VOID"] },
}

/** The left-hand list for both credit note pages, from the URL's view and search; also the query to keep on links */
export async function loadCreditNoteList(params: ListParams) {
    const view = one(params.view) ?? ""
    const filter = Object.hasOwn(VIEW_FILTER, view) ? VIEW_FILTER[view] : {}
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const { data, total } = await getCreditNotes(page, pageSize, { ...filter, search: one(params.search) })
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { creditNotes: data, total, page, pageSize, query }
}
