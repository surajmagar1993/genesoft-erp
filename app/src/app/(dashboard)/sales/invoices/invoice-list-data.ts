import { getInvoices, type InvoiceStatus, type InvoiceTypeEnum } from "@/app/actions/sales/invoices"

export type ListParams = { [key: string]: string | string[] | undefined }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** The left-hand list for both invoice pages, from the URL's filters; also the query to keep on links */
export async function loadInvoiceList(params: ListParams) {
    const status = one(params.status) as InvoiceStatus | undefined
    const type = one(params.type) as InvoiceTypeEnum | undefined
    const search = one(params.search)
    const page = Math.max(1, parseInt(one(params.page) || "1") || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(one(params.limit) || "20") || 20))
    const { data, total } = await getInvoices(page, pageSize, { status, type, search })
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x])))).toString()
    return { invoices: data, total, page, pageSize, query }
}
