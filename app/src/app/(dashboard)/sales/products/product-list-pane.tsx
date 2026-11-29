"use client"

import type { ProductDB } from "@/app/actions/sales/products"
import { DEFAULT_REORDER_POINT, stockLevel } from "@/lib/low-stock"
import { useRole } from "@/components/auth/role-context"
import { DocumentListPane, type DocRow } from "@/components/documents/document-list-pane"
import { formatMoney } from "../invoices/invoice-status"
import { PRODUCT_VIEWS } from "./product-list-data"
import { ProductImportExport } from "./product-import-export"

interface Props {
    products: ProductDB[]
    total: number
    page: number
    pageSize: number
    selectedId?: string
}

/** The item list down the left side: price and stock at a glance */
export function ProductListPane({ products, total, page, pageSize, selectedId }: Props) {
    // Adding items needs edit access (createProduct)
    const canEdit = useRole().can("USER")
    const rows: DocRow[] = products.map((p) => {
        const goods = p.type === "PRODUCT"
        const qty = Number(p.stock_qty || 0)
        const level = stockLevel(qty, p.reorder_point ?? DEFAULT_REORDER_POINT)
        return {
            id: p.id,
            title: p.name,
            amount: formatMoney(Number(p.unit_price || 0), p.currency),
            subtitle: [p.sku, p.unit ? `per ${p.unit}` : "", p.category].filter(Boolean).join(" · ") || (goods ? "Goods" : "Service"),
            status: !p.is_active ? { label: "Inactive", tone: "muted" } : goods ? { label: "Goods", tone: "info" } : { label: "Service", tone: "muted" },
            note: goods && p.is_active
                ? { text: qty <= 0 ? "Out of stock" : `${qty} ${p.unit || ""} in stock`.replace(/\s+/g, " "), tone: level === "OUT_OF_STOCK" ? "danger" : level === "LOW_STOCK" ? "warning" : "muted" }
                : undefined,
            csv: {
                Name: p.name,
                Type: goods ? "Goods" : "Service",
                SKU: p.sku ?? "",
                Code: p.hsn_sac_code ?? "",
                Unit: p.unit,
                Currency: p.currency,
                "Selling price": Number(p.unit_price || 0),
                "In stock": goods ? qty : "",
                Active: p.is_active ? "Yes" : "No",
            },
        }
    })

    return (
        <DocumentListPane
            title="Items"
            itemLabel="Item"
            basePath="/sales/products"
            rows={rows}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={[...PRODUCT_VIEWS]}
            searchLabel="Search items"
            searchPlaceholder="Search name, SKU, code or category"
            newHref={canEdit ? "/sales/products/new" : undefined}
            headerActions={<ProductImportExport />}
            csvName="items"
        />
    )
}
