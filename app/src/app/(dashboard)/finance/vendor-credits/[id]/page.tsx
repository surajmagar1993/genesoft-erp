import { notFound } from "next/navigation"
import { getVendorCredit } from "@/app/actions/finance/vendor-credits"
import { unwrap } from "@/lib/action-result"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../../sales/invoices/invoice-list-data"
import { VendorCreditListPane } from "../vendor-credit-list-pane"
import { loadVendorCreditList } from "../vendor-credit-list-data"
import { VendorCreditDetails } from "./vendor-credit-details"

export const dynamic = "force-dynamic"
export const metadata = { title: "Vendor credit | Genesoft ERP" }

export default async function VendorCreditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ListParams> }) {
    const { id } = await params
    const [res, list] = await Promise.all([getVendorCredit(id), loadVendorCreditList(await searchParams)])
    const credit = unwrap(res)
    if (!credit) notFound()
    return (
        <DocumentWorkspace listLabel="Vendor credit list" hasSelection list={<VendorCreditListPane {...list} selectedId={id} />}>
            <VendorCreditDetails key={id} credit={credit} listQuery={list.query} />
        </DocumentWorkspace>
    )
}
