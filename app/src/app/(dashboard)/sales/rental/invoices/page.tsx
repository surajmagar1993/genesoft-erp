import Link from "next/link"
import { FileText, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../invoices/invoice-list-data"
import { loadRentalInvoiceList } from "./rental-list-data"
import { RentalInvoiceListPane } from "./rental-list-pane"

export const dynamic = "force-dynamic"
export const metadata = { title: "Rental invoices | Genesoft ERP" }

export default async function RentalInvoicesPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadRentalInvoiceList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Rental invoice list" hasSelection={false} list={<RentalInvoiceListPane {...list} />}>
            <div className="flex h-[calc(100dvh-10rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <FileText className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick a rental invoice on the left to open it here</p>
                <p className="max-w-sm text-sm text-muted-foreground">You&apos;ll see the invoice as your customer does, the units on it and where each one is now.</p>
                <div className="flex flex-wrap justify-center gap-2">
                    <Button asChild><Link href="/sales/rental/invoices/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New rental invoice</Link></Button>
                    <Button asChild variant="outline"><Link href="/sales/rental/on-rent">Units on rent</Link></Button>
                </div>
            </div>
        </DocumentWorkspace>
    )
}
