import { getInvoices } from "@/app/actions/sales/invoices"
import { getRentalHireViews } from "@/app/actions/rental-invoices"
import { UNPAID, type ListParams } from "../../invoices/invoice-list-data"

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** Saved views of the rental invoice list (RENTAL_INVOICES_PLAN.md, screens) */
export const RENTAL_VIEWS = [
    { key: "all", label: "All rental invoices" },
    { key: "on_rent", label: "On rent" },
    { key: "due_back", label: "Due back" },
    { key: "overdue_return", label: "Overdue return" },
    { key: "draft", label: "Drafts" },
    { key: "unpaid", label: "Unpaid" },
    { key: "closed", label: "Closed" },
] as const

/** The left-hand list for the rental invoice pages, from the URL's view and search */
export async function loadRentalInvoiceList(params: ListParams) {
    const view = one(params.view)
    const search = one(params.search)
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    // On rent / Due back / Overdue return come from the units out now; Closed is every issued rental not covering any
    const hire = ["on_rent", "due_back", "overdue_return", "closed"].includes(view ?? "") ? await getRentalHireViews() : null
    const filter =
        view === "on_rent" ? { kinds: ["RENTAL" as const], ids: hire!.onRent }
        : view === "due_back" ? { kinds: ["RENTAL" as const], ids: hire!.dueBack }
        : view === "overdue_return" ? { kinds: ["RENTAL" as const], ids: hire!.overdue }
        : view === "closed" ? { kinds: ["RENTAL" as const], notIds: hire!.onRent, statuses: ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE", "PAID", "CANCELLED"] }
        : view === "draft" ? { kinds: ["RENTAL" as const, "RENTAL_CHARGES" as const], statuses: ["DRAFT"] }
        : view === "unpaid" ? { kinds: ["RENTAL" as const, "RENTAL_CHARGES" as const], statuses: UNPAID }
        : { kinds: ["RENTAL" as const, "RENTAL_CHARGES" as const] }
    const { data, total } = await getInvoices(page, pageSize, { search, ...filter })
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { invoices: data, total, page, pageSize, query }
}
