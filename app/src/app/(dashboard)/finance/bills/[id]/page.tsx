import { notFound } from "next/navigation"
import { isUuid } from "@/lib/utils"
import { getBill } from "@/app/actions/finance/bills"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../../sales/invoices/invoice-list-data"
import { BillListPane } from "../bill-list-pane"
import { loadBillList } from "../bill-list-data"
import BillDetailsClient from "./BillDetailsClient"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Bill details | Genesoft ERP",
  description: "View vendor bill details and line items.",
}

/** One bill, opened beside the bill list */
export default async function BillDetailsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ListParams> }) {
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [bill, list] = await Promise.all([getBill(id), loadBillList(await searchParams)])
  if (!bill) notFound()

  return (
    <DocumentWorkspace listLabel="Bill list" hasSelection list={<BillListPane {...list} selectedId={id} />}>
      <BillDetailsClient key={id} bill={bill} listQuery={list.query} />
    </DocumentWorkspace>
  )
}
