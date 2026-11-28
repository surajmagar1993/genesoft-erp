import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * Invoices side by side: the list on the left, the open invoice on the right.
 * Phones show one at a time: the list, or the invoice (with a link back).
 */
export function InvoiceWorkspace({ list, children, hasSelection }: { list: ReactNode; children: ReactNode; hasSelection: boolean }) {
    return (
        <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
            <aside
                aria-label="Invoice list"
                className={cn("lg:sticky lg:top-4 lg:h-[calc(100dvh-7rem)]", hasSelection && "hidden lg:block")}
            >
                {list}
            </aside>
            <section className={cn("min-w-0", !hasSelection && "hidden lg:block")}>{children}</section>
        </div>
    )
}
