import Link from "next/link"
import { Package, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RequireRole } from "@/components/auth/role-context"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../invoices/invoice-list-data"
import { ProductListPane } from "./product-list-pane"
import { loadProductList } from "./product-list-data"

export const dynamic = "force-dynamic"

export const metadata = { title: "Items | Genesoft ERP", description: "Goods and services you sell and buy." }

export default async function ProductsPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const list = await loadProductList(await searchParams)
    return (
        <DocumentWorkspace listLabel="Item list" hasSelection={false} list={<ProductListPane {...list} />}>
            <div className="flex h-[calc(100dvh-7rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <Package className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick an item on the left to open it here</p>
                <p className="max-w-sm text-sm text-muted-foreground">You&apos;ll see its prices, stock in each warehouse, and where it was sold and bought.</p>
                <RequireRole min="USER"><Button asChild><Link href="/sales/products/new"><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New item</Link></Button></RequireRole>
            </div>
        </DocumentWorkspace>
    )
}
