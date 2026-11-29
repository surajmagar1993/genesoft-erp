/** Reorder point when an item has no warehouse stock rows (warehouse_stocks.reorder_point's default) */
export const DEFAULT_REORDER_POINT = 10

/** An item's reorder point: the lowest across its warehouses (Inventory and Items use the same rule) */
export function reorderPointOf(points: number[]): number {
    return points.length ? Math.min(...points) : DEFAULT_REORDER_POINT
}

/** Out of stock at 0 or less, low at or below the reorder point */
export function stockLevel(qty: number, reorderPoint: number): "OUT_OF_STOCK" | "LOW_STOCK" | "IN_STOCK" {
    return qty <= 0 ? "OUT_OF_STOCK" : qty <= reorderPoint ? "LOW_STOCK" : "IN_STOCK"
}
