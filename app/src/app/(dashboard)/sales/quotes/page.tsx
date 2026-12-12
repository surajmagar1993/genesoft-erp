import Link from "next/link"
import { FileText, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../invoices/invoice-list-data"
import { QuoteListPane } from "./quote-list-pane"
import { loadQuoteList } from "./quote-list-data"

export const metadata = { title: "Quotes | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function QuotesPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadQuoteList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Quote list" hasSelection={false} list={<QuoteListPane {...list} />}>
            <div className="flex h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <FileText className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick a quote on the left to open it here</p>
                <p className="max-w-sm text-sm text-muted-foreground">You&apos;ll see the quotation as your customer does, and can send it, turn it into an order or invoice, or mark it accepted.</p>
                <Button asChild><Link href="/sales/quotes/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New quote</Link></Button>
            </div>
        </DocumentWorkspace>
    )
}
