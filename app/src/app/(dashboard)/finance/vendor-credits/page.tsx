import Link from "next/link"
import { Plus, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RequireRole } from "@/components/auth/role-context"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../sales/invoices/invoice-list-data"
import { VendorCreditListPane } from "./vendor-credit-list-pane"
import { loadVendorCreditList } from "./vendor-credit-list-data"

export const dynamic = "force-dynamic"
export const metadata = { title: "Vendor credits | Genesoft ERP", description: "Credit your suppliers owe you: use it on their bills or record their refund." }

export default async function VendorCreditsPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadVendorCreditList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Vendor credit list" hasSelection={false} list={<VendorCreditListPane {...list} />}>
            <div className="flex h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <Undo2 className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick a vendor credit on the left to open it here</p>
                <p className="max-w-sm text-sm text-muted-foreground">Record a credit note you got from a supplier, then use it on their bills or record the refund they send.</p>
                <RequireRole min="MANAGER"><Button asChild><Link href="/finance/vendor-credits/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New vendor credit</Link></Button></RequireRole>
            </div>
        </DocumentWorkspace>
    )
}
