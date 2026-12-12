import { notFound } from "next/navigation"
import { getCreditNote } from "@/app/actions/sales/credit-notes"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../invoices/invoice-list-data"
import { CreditNoteListPane } from "../credit-note-list-pane"
import { loadCreditNoteList } from "../credit-note-list-data"
import CreditNoteDetailsClient from "./credit-note-details-client"

export const metadata = { title: "Credit note | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** One credit note, opened beside the list */
export default async function CreditNotePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ListParams> }) {
    const { id } = await params
    const [note, list] = await Promise.all([getCreditNote(id), loadCreditNoteList(await searchParams)])
    if (!note) notFound()
    return (
        <DocumentWorkspace listLabel="Credit note list" hasSelection list={<CreditNoteListPane {...list} selectedId={id} />}>
            <CreditNoteDetailsClient key={id} note={note} listQuery={list.query} />
        </DocumentWorkspace>
    )
}
