import { notFound } from "next/navigation"
import { isUuid } from "@/lib/utils"
import { getQuoteView } from "@/app/actions/sales/quotes"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../invoices/invoice-list-data"
import { QuoteListPane } from "../quote-list-pane"
import { loadQuoteList } from "../quote-list-data"
import QuoteDetailsClient from "./quote-details-client"

export const metadata = { title: "Quote | Genesoft ERP" }

export const dynamic = "force-dynamic"

interface Props {
    params: Promise<{ id: string }>
    searchParams: Promise<ListParams>
}

/** One quote, opened beside the quote list */
export default async function QuoteDetailPage({ params, searchParams }: Props) {
    const { id } = await params
    if (!isUuid(id)) notFound()
    const [quote, list] = await Promise.all([getQuoteView(id), loadQuoteList(await searchParams)])
    if (!quote) notFound()
    return (
        <DocumentWorkspace listLabel="Quote list" hasSelection list={<QuoteListPane {...list} selectedId={id} />}>
            <QuoteDetailsClient key={id} quote={quote} listQuery={list.query} />
        </DocumentWorkspace>
    )
}
