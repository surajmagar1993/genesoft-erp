import Link from "next/link"
import { Plus, ShoppingCart } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../invoices/invoice-list-data"
import { OrderListPane } from "./order-list-pane"
import { loadOrderList } from "./order-list-data"

export const metadata = { title: "Sales orders | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function OrdersPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadOrderList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Sales order list" hasSelection={false} list={<OrderListPane {...list} />}>
            <div className="flex h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <ShoppingCart className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick a sales order on the left to open it here</p>
                <p className="max-w-sm text-sm text-muted-foreground">You&apos;ll see the order as your customer does, and can send the confirmation, track it to delivery and turn it into an invoice.</p>
                <Button asChild><Link href="/sales/orders/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New sales order</Link></Button>
            </div>
        </DocumentWorkspace>
    )
}
