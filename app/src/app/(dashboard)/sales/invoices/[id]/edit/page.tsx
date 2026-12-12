import { isRecordId } from "@/lib/utils"
import { notFound } from "next/navigation"
import { getInvoiceById } from "@/app/actions/sales/invoices"
import EditInvoiceClient from "./edit-invoice-client"

export const metadata = { title: "Edit invoice | Genesoft ERP" }

interface Props {
    params: Promise<{ id: string }>
}

export default async function EditInvoicePage({ params }: Props) {
    const { id } = await params
    if (!isRecordId(id)) notFound()
    const invoice = await getInvoiceById(id)

    if (!invoice) notFound()

    return <EditInvoiceClient invoice={invoice} />
}
