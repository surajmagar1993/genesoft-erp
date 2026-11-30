import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * A document list on the left and the open record on the right (invoices, quotes, orders, bills, …).
 * Phones show one at a time: the list, or the record (with a link back).
 */
export function DocumentWorkspace({ list, children, hasSelection, listLabel }: { list: ReactNode; children: ReactNode; hasSelection: boolean; listLabel: string }) {
    return (
        <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
            <aside
                aria-label={listLabel}
                className={cn("lg:sticky lg:top-4 lg:h-[calc(100dvh-7rem)]", hasSelection && "hidden lg:block")}
            >
                {list}
            </aside>
            <section className={cn("min-w-0", !hasSelection && "hidden lg:block")}>
                {/* Below lg the list (and its h1) is hidden while a record is open: give the page its heading */}
                {hasSelection && <h1 className="sr-only lg:hidden">{listLabel.replace(/ list$/, "s")}</h1>}
                {children}
            </section>
        </div>
    )
}
