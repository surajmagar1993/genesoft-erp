import { getInvoices, type InvoiceStatus, type InvoiceTypeEnum } from "@/app/actions/sales/invoices"

export type ListParams = { [key: string]: string | string[] | undefined }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** Invoices still waiting for money */
export const UNPAID = ["SENT", "VIEWED", "PARTIALLY_PAID", "OVERDUE"]

/** Saved views in the list's title (?view=), as Zoho Books */
export const INVOICE_VIEWS = [
    { key: "all", label: "All invoices" },
    { key: "draft", label: "Drafts" },
    { key: "unpaid", label: "Unpaid" },
    { key: "overdue", label: "Overdue" },
    { key: "paid", label: "Paid" },
    { key: "cancelled", label: "Cancelled" },
    { key: "rental", label: "Rental" },
] as const

function viewFilter(view: string | undefined): { statuses?: string[]; overdue?: boolean; kinds?: ("RENTAL" | "RENTAL_CHARGES")[] } {
    switch (view) {
        case "draft": return { statuses: ["DRAFT"] }
        case "unpaid": return { statuses: UNPAID }
        case "overdue": return { statuses: UNPAID, overdue: true }
        case "paid": return { statuses: ["PAID"] }
        case "cancelled": return { statuses: ["CANCELLED"] }
        case "rental": return { kinds: ["RENTAL", "RENTAL_CHARGES"] }
        default: return {}
    }
}

/** The left-hand list for both invoice pages, from the URL's view and filters; also the query to keep on links */
export async function loadInvoiceList(params: ListParams) {
    // ?status= still works for older links; the saved view (?view=) is the usual way
    const status = one(params.status) as InvoiceStatus | undefined
    const type = one(params.type) as InvoiceTypeEnum | undefined
    const search = one(params.search)
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const { data, total } = await getInvoices(page, pageSize, { status, type, search, ...(status ? {} : viewFilter(one(params.view))) })
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { invoices: data, total, page, pageSize, query }
}
