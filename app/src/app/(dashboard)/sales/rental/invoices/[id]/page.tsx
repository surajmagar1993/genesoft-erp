import { notFound, redirect } from "next/navigation"
import { isRecordId } from "@/lib/utils"
import { getInvoiceById } from "@/app/actions/sales/invoices"
import { getPaymentsByInvoice } from "@/app/actions/finance/payments"
import { RentalUnitsPanel } from "@/components/rentals/rental-units-panel"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import InvoiceDetailsClient from "../../../invoices/[id]/invoice-details-client"
import type { ListParams } from "../../../invoices/invoice-list-data"
import { loadRentalInvoiceList } from "../rental-list-data"
import { RentalInvoiceListPane } from "../rental-list-pane"

export const metadata = { title: "Rental invoice | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** One rental invoice, opened beside the rental invoice list */
export default async function RentalInvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ListParams> }) {
    const { id } = await params
    if (!isRecordId(id)) notFound()
    const [invoice, payments, list] = await Promise.all([getInvoiceById(id), getPaymentsByInvoice(id), loadRentalInvoiceList(await searchParams)])
    if (!invoice) notFound()
    if (!invoice.kind || invoice.kind === "STANDARD") redirect(`/sales/invoices/${id}`)
    return (
        <DocumentWorkspace listLabel="Rental invoice list" hasSelection list={<RentalInvoiceListPane {...list} selectedId={id} />}>
            <InvoiceDetailsClient
                key={id}
                invoice={invoice}
                payments={payments}
                listQuery={list.query}
                basePath="/sales/rental/invoices"
                rental={<RentalUnitsPanel invoice={invoice} basePath="/sales/rental/invoices" />}
            />
        </DocumentWorkspace>
    )
}
