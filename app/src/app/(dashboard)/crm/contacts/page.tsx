import Link from "next/link"
import { Plus, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../sales/invoices/invoice-list-data"
import { CustomerListPane } from "./customer-list-pane"
import { loadCustomerList } from "./customer-list-data"

export const metadata = { title: "Customers | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function CustomersPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadCustomerList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Customer list" hasSelection={false} list={<CustomerListPane {...list} />}>
            <div className="flex h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <Users className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick a customer on the left to open them here</p>
                <p className="max-w-sm text-sm text-muted-foreground">You&apos;ll see what they owe, their invoices, quotes, orders and payments, their statement and your notes and tasks.</p>
                <Button asChild><Link href="/crm/contacts/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New customer</Link></Button>
            </div>
        </DocumentWorkspace>
    )
}
