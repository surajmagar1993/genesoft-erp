"use server"

import { actionErrorMessage } from "@/lib/safe-action"
import { reportCaught } from "@/lib/error-reporting"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { revalidatePath } from "next/cache"
import { fromRow, toRow } from "@/lib/pg-row"
import { isUuid } from "@/lib/utils"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getTenantDefaults } from "@/lib/tenant-defaults"
import { getTenantTaxContext, productTaxRate } from "@/lib/tenant-tax"
import { DEFAULT_REORDER_POINT, reorderPointOf } from "@/lib/low-stock"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "sales" as const

/* ── Types ── */
export type ProductType = "PRODUCT" | "SERVICE"

export interface ProductDB {
  id: string
  tenant_id: string
  type: ProductType
  name: string
  category: string | null
  brand: string | null
  model_no: string | null
  serial_no: string | null
  sku: string | null
  hsn_sac_code: string | null
  description: string | null
  custom_attributes: Prisma.JsonValue
  unit_price: number
  currency: string
  unit: string
  tax_group_id: string | null
  stock_qty: number
  image_url: string | null
  is_active: boolean
  /** One item per model, units as serial numbers (SERIAL_ITEMS_PLAN.md) */
  tracks_serials: boolean
  /** Lowest reorder point across its warehouses (list only; Inventory's rule) */
  reorder_point?: number
  created_at: string
  updated_at: string
}


/*
 * The live products table names its price column "unitPrice" (camelCase),
 * while the screens use unit_price. Translate only here, at the database edge.
 */
const WRITABLE_COLUMNS = [
  "type", "name", "category", "brand", "model_no", "serial_no", "sku", "hsn_sac_code", "description",
  "currency", "unit", "stock_qty", "is_active", "custom_attributes", "tax_group_id",
] as const

function toDbRow(input: Record<string, unknown>): Record<string, unknown> {
  const row: Record<string, unknown> = {}
  for (const key of WRITABLE_COLUMNS) if (input[key] !== undefined) row[key] = input[key]
  if (input.unit_price !== undefined) {
    const price = Number(input.unit_price)
    if (!Number.isFinite(price) || price < 0) throw new Error("Unit price must be zero or more")
    row.unitPrice = price
  }
  if (row.type !== undefined && row.type !== "PRODUCT" && row.type !== "SERVICE") throw new Error("Type must be PRODUCT or SERVICE")
  if (row.name !== undefined && !String(row.name).trim()) throw new Error("Product name is required")
  return row
}

function fromDbRow<T extends Record<string, unknown>>(row: T): ProductDB {
  const { unitPrice, ...rest } = row as T & { unitPrice?: unknown }
  return { ...(rest as unknown as ProductDB), unit_price: Number(unitPrice ?? (row as { unit_price?: unknown }).unit_price ?? 0) }
}

/** Form fields → Prisma data; the tax group must be this business's own. */
async function productData(tenantId: string, input: Record<string, unknown>): Promise<Prisma.ProductUncheckedUpdateManyInput> {
  const data = fromRow("Product", toDbRow(input)) as Prisma.ProductUncheckedUpdateManyInput
  if (typeof data.taxGroupId === "string" && !(await prisma.taxGroup.findFirst({ where: { id: data.taxGroupId, tenantId }, select: { id: true } }))) {
    throw new Error("Tax group not found")
  }
  // A product without a currency is priced in the business's own (never an assumed INR)
  if ("currency" in data && !String(data.currency ?? "").trim()) data.currency = (await getTenantDefaults(tenantId)).currencyCode
  return data
}

/* ── Read All ── */
/** Filters for the items list: goods or services, stock running out, inactive, name/SKU/code search */
export type ProductListFilters = { type?: ProductType; stock?: "low"; active?: boolean; search?: string }

export async function getProducts(
  page: number = 1,
  limit: number = 10,
  filters: ProductListFilters = {}
): Promise<{ data: ProductDB[]; total: number }> {
  try {
    const tenantId = await getTenantId(MODULE)
    const search = filters.search?.trim()
    // Low = stock at or below the item's reorder point (lowest across warehouses, else the default): compares columns, so SQL
    const lowIds = filters.stock === "low"
      ? (await prisma.$queryRaw<{ id: string }[]>`
          select p.id from products p left join warehouse_stocks ws on ws.product_id = p.id
          where p.tenant_id = ${tenantId}::uuid and p.type = 'PRODUCT' and p.is_active
          group by p.id having p.stock_qty <= coalesce(min(ws.reorder_point), ${DEFAULT_REORDER_POINT})`).map((r) => r.id)
      : null
    const where: Prisma.ProductWhereInput = {
      tenantId,
      ...(filters.type ? { type: filters.type } : {}),
      ...(lowIds ? { id: { in: lowIds } } : {}),
      ...(filters.active !== undefined ? { isActive: filters.active } : {}),
      ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { sku: { contains: search, mode: "insensitive" } }, { hsnSacCode: { contains: search, mode: "insensitive" } }, { category: { contains: search, mode: "insensitive" } }] } : {}),
    }
    const [rows, total] = await Promise.all([
      prisma.product.findMany({ where, include: { warehouseStocks: { select: { reorderPoint: true } } }, orderBy: { name: "asc" }, skip: (page - 1) * limit, take: limit }),
      prisma.product.count({ where }),
    ])
    return {
      data: rows.map(({ warehouseStocks, ...r }) => ({ ...fromDbRow(toRow("Product", r)), reorder_point: reorderPointOf(warehouseStocks.map((s) => Number(s.reorderPoint))) })),
      total,
    }
  } catch (err) {
    // Shown to the user as an empty list: make sure the fault reaches System Logs
    await reportCaught(err, "getProducts")
    return { data: [], total: 0 }
  }
}

/** One line where the item was sold (invoice) or bought (bill) */
export interface ProductMovementLine {
  documentId: string
  number: string
  date: string
  party: string
  quantity: number
  unitPrice: number
  currency: string
}

/** An item with its stock in each warehouse, tax rate, and where it was recently sold and bought */
export interface ProductDetail {
  product: ProductDB
  taxRate: number
  stock: { warehouseId: string; name: string; code: string; quantity: number }[]
  /** Lowest reorder point across its warehouses (Inventory's rule) */
  reorderPoint: number
  sales: ProductMovementLine[]
  /** Null without Finance or Purchase access */
  purchases: ProductMovementLine[] | null
  /** Price on the newest supplier bill (there's no stored purchase price) */
  lastPurchasePrice: { amount: number; currency: string } | null
  /** Units on invoices that aren't drafts or cancelled */
  unitsSold: number
}

export async function getProductDetail(id: string): Promise<ProductDetail | null> {
  if (!isUuid(id)) return null
  const tenantId = await getTenantId(MODULE)
  const row = await prisma.product.findFirst({
    where: { id, tenantId },
    include: { taxGroup: { select: { taxRates: { select: { name: true, rate: true, isActive: true } } } } },
  })
  if (!row) return null
  // Sales = issued tax invoices (not proformas, credit/debit notes, drafts or cancelled)
  const sold = { productId: id, invoice: { tenantId, type: "TAX_INVOICE", status: { notIn: ["DRAFT", "CANCELLED"] } } } satisfies Prisma.InvoiceItemWhereInput
  // Supplier bills and costs are Finance/Purchase information
  const seesPurchases = await getTenantId(["finance", "purchase"]).then(() => true, () => false)
  const [ctx, stock, sales, purchases, units] = await Promise.all([
    getTenantTaxContext(tenantId),
    prisma.warehouseStock.findMany({ where: { productId: id, warehouse: { tenantId } }, include: { warehouse: { select: { name: true, code: true } } }, orderBy: { warehouse: { name: "asc" } } }),
    prisma.invoiceItem.findMany({
      where: sold,
      select: { quantity: true, unitPrice: true, invoice: { select: { id: true, invoiceNumber: true, invoiceDate: true, currencyCode: true, contact: { select: { displayName: true } } } } },
      orderBy: { invoice: { invoiceDate: "desc" } },
      take: 20,
    }),
    !seesPurchases ? Promise.resolve(null) : prisma.billItem.findMany({
      where: { productId: id, bill: { tenantId, status: { notIn: ["DRAFT", "VOID"] } } },
      select: { quantity: true, unitPrice: true, bill: { select: { id: true, billNumber: true, billDate: true, currencyCode: true, contact: { select: { displayName: true } } } } },
      orderBy: { bill: { billDate: "desc" } },
      take: 20,
    }),
    prisma.invoiceItem.aggregate({ where: sold, _sum: { quantity: true } }),
  ])
  const { taxGroup, ...plain } = row
  return {
    product: fromDbRow(toRow("Product", plain)),
    taxRate: productTaxRate(taxGroup as never, ctx.regime.defaultRate),
    stock: stock.map((s) => ({ warehouseId: s.warehouseId, name: s.warehouse.name, code: s.warehouse.code, quantity: Number(s.quantity) })),
    reorderPoint: reorderPointOf(stock.map((s) => Number(s.reorderPoint))),
    sales: sales.map((s) => ({ documentId: s.invoice.id, number: s.invoice.invoiceNumber, date: s.invoice.invoiceDate.toISOString(), party: s.invoice.contact?.displayName ?? "—", quantity: Number(s.quantity), unitPrice: Number(s.unitPrice), currency: s.invoice.currencyCode })),
    purchases: purchases && purchases.map((b) => ({ documentId: b.bill.id, number: b.bill.billNumber, date: b.bill.billDate.toISOString(), party: b.bill.contact?.displayName ?? "—", quantity: Number(b.quantity), unitPrice: Number(b.unitPrice), currency: b.bill.currencyCode })),
    lastPurchasePrice: purchases?.[0] ? { amount: Number(purchases[0].unitPrice), currency: purchases[0].bill.currencyCode } : null,
    unitsSold: Number(units._sum.quantity ?? 0),
  }
}

/* ── Read One ── */
export async function getProductById(id: string): Promise<ProductDB | null> {
  if (!isUuid(id)) return null
  const tenantId = await getTenantId(MODULE)
  const row = await prisma.product.findFirst({ where: { id, tenantId } })
  return row ? fromDbRow(toRow("Product", row)) : null
}

/* ── Create ── */
export interface CreateProductPayload {
  type: ProductType
  name: string
  category?: string
  brand?: string
  model_no?: string
  serial_no?: string
  sku?: string
  hsn_sac_code?: string
  description?: string
  unit_price: number
  currency?: string
  unit?: string
  stock_qty?: number
  is_active?: boolean
  custom_attributes?: Prisma.InputJsonValue
  tax_group_id?: string | null
  /** New goods only: start with serial numbers (stock then comes from the serials, so it starts at 0) */
  tracks_serials?: boolean
}

export async function createProduct(
  payload: CreateProductPayload
): Promise<{ id: string | null; error: string | null }> {
  const tenantId = await getTenantWriterId(MODULE)

  try {
    const data = await productData(tenantId, payload as unknown as Record<string, unknown>)
    if (payload.tracks_serials === true && (data.type ?? "PRODUCT") === "PRODUCT") Object.assign(data, { tracksSerials: true, stockQty: 0, serialNo: null })
    const row = await prisma.product.create({ data: { ...(data as Omit<Prisma.ProductUncheckedCreateInput, "tenantId">), tenantId }, select: { id: true } })
    revalidatePath("/sales/products")
    return { id: row.id, error: null }
  } catch (err) {
    console.error("createProduct error:", err)
    return { id: null, error: await actionErrorMessage(err, "Invalid product") }
  }
}

/* ── Update ── */
export interface UpdateProductPayload extends CreateProductPayload {
  id: string
}

export async function updateProduct(
  payload: UpdateProductPayload
): Promise<{ error: string | null }> {
  const tenantId = await getTenantWriterId(MODULE)
  const { id, ...fields } = payload

  try {
    const data = await productData(tenantId, fields as unknown as Record<string, unknown>)
    const current = await prisma.product.findFirst({ where: { id, tenantId }, select: { tracksSerials: true } })
    if (!current) return { error: "Product not found" }
    if (current.tracksSerials) {
      // Its stock is the count of its serials and its units each have their own: neither is edited here
      delete data.stockQty
      delete data.serialNo
      if (data.type === "SERVICE") return { error: "An item with serial numbers stays goods" }
    }
    const { count } = await prisma.product.updateMany({ where: { id, tenantId }, data })
    if (count === 0) return { error: "Product not found" }
  } catch (err) {
    console.error("updateProduct error:", err)
    return { error: await actionErrorMessage(err, "Invalid product") }
  }

  revalidatePath("/sales/products")
  revalidatePath(`/sales/products/${id}`)
  return { error: null }
}

/* ── Delete ── */
export async function deleteProduct(id: string): Promise<{ error: string | null }> {
  try {
    const tenantId = await getTenantManagerId(MODULE)
    const { count } = await prisma.product.deleteMany({ where: { id, tenantId } })
    if (count === 0) return { error: "Product not found" }
  } catch (err) {
    console.error("deleteProduct error:", err)
    if ((err as { code?: string })?.code === "P2003") return { error: "This product is used on invoices, orders or stock records, so it can't be deleted. Mark it inactive instead." }
    return { error: await actionErrorMessage(err, "Failed to delete product") }
  }

  revalidatePath("/sales/products")
  return { error: null }
}

/* ── Import / Export ── */
export async function exportProducts(limit: number = 1000): Promise<ProductDB[]> {
  const tenantId = await getTenantId(MODULE)
  const rows = await prisma.product.findMany({ where: { tenantId }, orderBy: { name: "asc" }, take: Math.min(Math.max(1, limit), 10_000) })
  return rows.map((r) => fromDbRow(toRow("Product", r)))
}

export async function importProducts(
  // Rows of the uploaded file: column name → cell
  products: Record<string, string | number | boolean | null | undefined>[]
): Promise<{ error: string | null; count: number }> {
  const tenantId = await getTenantWriterId(MODULE)

  const tenant = await getTenantDefaults(tenantId)
  let insertData: Record<string, unknown>[]
  try {
    if (!Array.isArray(products) || products.length === 0) throw new Error("The file has no products")
    if (products.length > 5000) throw new Error("Import up to 5,000 products at a time")
    insertData = products.map((p, i) => {
      try {
        // A row without a name is reported, not saved under a made-up name
        if (!String(p.name ?? "").trim()) throw new Error("the product name is missing")
        // Only real product columns are imported; anything else in the file is ignored
        return {
          ...toDbRow({
            ...p,
            // A text cell (a CSV) isn't attribute JSON: keep the default rather than save "[object Object]"
            custom_attributes: typeof p.custom_attributes === "object" ? p.custom_attributes : undefined,
            name: p.name,
            type: String(p.type || "PRODUCT").toUpperCase(),
            unit_price: p.unit_price ?? p.unitPrice ?? 0,
            currency: p.currency || tenant.currencyCode,
            unit: p.unit || "Nos",
            stock_qty: p.stock_qty !== undefined && p.stock_qty !== "" ? parseFloat(String(p.stock_qty)) || 0 : 0,
            is_active: p.is_active === undefined || p.is_active === "" ? true : p.is_active === true || p.is_active === "true",
          }),
          tenant_id: tenantId,
        }
      } catch (err) {
        throw new Error(`Row ${i + 1}: ${err instanceof Error ? err.message : "invalid"}`)
      }
    })
  } catch (err) {
    return { error: await actionErrorMessage(err, "Invalid file"), count: 0 }
  }

  let created: { count: number }
  try {
    created = await prisma.product.createMany({ data: insertData.map((r) => ({ ...(fromRow("Product", r) as Omit<Prisma.ProductCreateManyInput, "tenantId">), tenantId })) })
  } catch (err) {
    console.error("importProducts error:", err)
    return { error: await actionErrorMessage(err, "Failed to import products"), count: 0 }
  }

  revalidatePath("/sales/products")
  return { error: null, count: created.count }
}

/* ── For document forms (invoice line picker) ── */
export interface DocumentProduct {
  id: string
  name: string
  type: ProductType
  unitPrice: number
  hsnSacCode: string
  /** Tax rate from the product's tax group, else the business's standard rate */
  taxRate: number
  unit: string
  stockQty: number
  /** Sold by serial number: invoice lines name the units */
  tracksSerials: boolean
}

export async function getProductsForDocuments(): Promise<DocumentProduct[]> {
  const tenantId = await getTenantId(MODULE)
  const defaultRate = (await getTenantTaxContext(tenantId)).regime.defaultRate
  const rows = await prisma.product.findMany({
    where: { tenantId, isActive: true },
    select: { id: true, name: true, type: true, unitPrice: true, hsnSacCode: true, unit: true, stockQty: true, tracksSerials: true, taxGroup: { select: { taxRates: { select: { name: true, rate: true, isActive: true } } } } },
    orderBy: { name: "asc" },
    take: 1000,
  })
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    unitPrice: Number(p.unitPrice || 0),
    hsnSacCode: p.hsnSacCode || "",
    taxRate: productTaxRate(p.taxGroup as never, defaultRate),
    unit: p.unit || "",
    stockQty: Number(p.stockQty || 0),
    tracksSerials: p.tracksSerials && p.type === "PRODUCT",
  }))
}
