import { isRecordId } from "@/lib/utils"
import { notFound } from "next/navigation"
import { getInvoiceById } from "@/app/actions/sales/invoices"
import { getPaymentsByInvoice } from "@/app/actions/finance/payments"
import InvoiceDetailsClient from "./invoice-details-client"
import { InvoiceListPane } from "../invoice-list-pane"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import { loadInvoiceList, type ListParams } from "../invoice-list-data"
import { RentalUnitsPanel } from "@/components/rentals/rental-units-panel"

export const metadata = { title: "Invoice | Genesoft ERP" }

export const dynamic = "force-dynamic"

interface Props {
    params: Promise<{ id: string }>
    searchParams: Promise<ListParams>
}

/** One invoice, opened beside the invoice list */
export default async function InvoiceDetailsPage({ params, searchParams }: Props) {
    const { id } = await params
    if (!isRecordId(id)) notFound()
    const [invoice, payments, list] = await Promise.all([getInvoiceById(id), getPaymentsByInvoice(id), loadInvoiceList(await searchParams)])
    if (!invoice) notFound()

    return (
        <DocumentWorkspace listLabel="Invoice list" hasSelection list={<InvoiceListPane {...list} selectedId={id} />}>
            <InvoiceDetailsClient key={id} invoice={invoice} payments={payments} listQuery={list.query} rental={<RentalUnitsPanel invoice={invoice} basePath="/sales/rental/invoices" />} />
        </DocumentWorkspace>
    )
}
