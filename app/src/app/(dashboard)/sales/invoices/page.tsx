import Link from "next/link"
import { FileText, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InvoiceListPane } from "./invoice-list-pane"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import { loadInvoiceList, type ListParams } from "./invoice-list-data"

export const dynamic = "force-dynamic"

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadInvoiceList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Invoice list" hasSelection={false} list={<InvoiceListPane {...list} />}>
            <div className="flex h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <FileText className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick an invoice on the left to open it here</p>
                <p className="max-w-sm text-sm text-muted-foreground">You&apos;ll see the invoice as your customer does, with its payments and everything you can do with it.</p>
                <Button asChild><Link href="/sales/invoices/new"><Plus className="mr-1 h-4 w-4" /> New invoice</Link></Button>
            </div>
        </DocumentWorkspace>
    )
}
