import { notFound } from "next/navigation"
import { getProductDetail } from "@/app/actions/sales/products"
import { getInvoiceTaxRegime } from "@/app/actions/sales/tax"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../invoices/invoice-list-data"
import { ProductListPane } from "../product-list-pane"
import { loadProductList } from "../product-list-data"
import ProductDetailsClient from "./product-details-client"

export const metadata = { title: "Item | Genesoft ERP" }

export const dynamic = "force-dynamic"

/** One item, opened beside the item list */
export default async function ProductDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ListParams> }) {
    const { id } = await params
    const [detail, regime, list] = await Promise.all([getProductDetail(id), getInvoiceTaxRegime(), loadProductList(await searchParams)])
    if (!detail) notFound()
    return (
        <DocumentWorkspace listLabel="Item list" hasSelection list={<ProductListPane {...list} selectedId={id} />}>
            <ProductDetailsClient key={id} detail={detail} isIndia={regime.mode === "IN_GST"} taxLabel={regime.taxLabel} listQuery={list.query} />
        </DocumentWorkspace>
    )
}
