import Link from "next/link"
import { Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../invoices/invoice-list-data"
import { loadRentalCustomerList } from "./customer-list-data"
import { RentalCustomerListPane } from "./customer-list-pane"

export const dynamic = "force-dynamic"
export const metadata = { title: "Rental customers | Genesoft ERP" }

export default async function RentalCustomersPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadRentalCustomerList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Rental customer list" hasSelection={false} list={<RentalCustomerListPane {...list} />}>
            <div className="flex h-[calc(100dvh-10rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <Users className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick a customer on the left to open them here</p>
                <p className="max-w-sm text-sm text-muted-foreground">You&apos;ll see the units they have on rent, their rental invoices and the units they returned.</p>
                <div className="flex flex-wrap justify-center gap-2">
                    <Button asChild variant="outline"><Link href="/sales/rental/on-rent">Units on rent</Link></Button>
                    <Button asChild variant="outline"><Link href="/sales/rental/invoices">Rental invoices</Link></Button>
                </div>
            </div>
        </DocumentWorkspace>
    )
}
