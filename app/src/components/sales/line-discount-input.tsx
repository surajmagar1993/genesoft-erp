"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

type Kind = "PERCENT" | "FIXED"

/** A line's own discount: a number plus a %/amount switch (invoices, quotes, orders) */
export function LineDiscountInput({ id, value, type, currencySymbol, onChange, className }: {
    id: string
    className?: string
    value: number | undefined
    type: Kind | undefined
    currencySymbol: string
    onChange: (discount: number, type: Kind) => void
}) {
    const kind: Kind = type === "FIXED" ? "FIXED" : "PERCENT"
    const next: Kind = kind === "PERCENT" ? "FIXED" : "PERCENT"
    return (
        <div className={cn("space-y-1", className)}>
            <Label htmlFor={id} className="text-xs text-muted-foreground">Discount</Label>
            <div className="flex">
                <Input
                    id={id}
                    type="number"
                    min={0}
                    max={kind === "PERCENT" ? 100 : undefined}
                    step="0.01"
                    value={value || ""}
                    placeholder="0"
                    onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0), kind)}
                    className="rounded-r-none text-sm"
                />
                <button
                    type="button"
                    // Cleared: 250 (an amount) isn't 250%
                    onClick={() => onChange(0, next)}
                    className="h-9 min-w-9 shrink-0 rounded-r-md border border-l-0 bg-muted px-2 text-sm font-medium hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                    aria-label={kind === "PERCENT" ? "Discount in percent. Switch to an amount" : "Discount as an amount. Switch to percent"}
                >
                    {kind === "PERCENT" ? "%" : currencySymbol}
                </button>
            </div>
        </div>
    )
}
