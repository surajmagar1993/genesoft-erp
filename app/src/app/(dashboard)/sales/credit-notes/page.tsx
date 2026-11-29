import Link from "next/link"
import { FileMinus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RequireRole } from "@/components/auth/role-context"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../invoices/invoice-list-data"
import { CreditNoteListPane } from "./credit-note-list-pane"
import { loadCreditNoteList } from "./credit-note-list-data"

export const dynamic = "force-dynamic"

export const metadata = { title: "Credit Notes | Genesoft ERP", description: "Credit you owe customers: use it on their invoices or refund it." }

export default async function CreditNotesPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadCreditNoteList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Credit note list" hasSelection={false} list={<CreditNoteListPane {...list} />}>
            <div className="flex h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <FileMinus className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick a credit note on the left to open it here</p>
                <p className="max-w-sm text-sm text-muted-foreground">Use its credit on the customer&apos;s unpaid invoices, or refund it.</p>
                <RequireRole min="MANAGER"><Button asChild><Link href="/sales/credit-notes/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New credit note</Link></Button></RequireRole>
            </div>
        </DocumentWorkspace>
    )
}
