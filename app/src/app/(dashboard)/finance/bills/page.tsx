import Link from "next/link"
import { Plus, ReceiptText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../sales/invoices/invoice-list-data"
import { BillListPane } from "./bill-list-pane"
import { loadBillList } from "./bill-list-data"

export const dynamic = "force-dynamic"

export const metadata = { title: "Bills | Genesoft ERP", description: "Supplier bills, what's due and what's paid." }

export default async function BillsPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadBillList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Bill list" hasSelection={false} list={<BillListPane {...list} />}>
            <div className="flex h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <ReceiptText className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick a bill on the left to open it here</p>
                <p className="max-w-sm text-sm text-muted-foreground">You&apos;ll see what&apos;s still due, record payments to the supplier and edit the bill.</p>
                <Button asChild><Link href="/finance/bills/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New bill</Link></Button>
            </div>
        </DocumentWorkspace>
    )
}
