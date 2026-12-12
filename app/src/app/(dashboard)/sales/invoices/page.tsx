import Link from "next/link"
import { FileText, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { InvoiceListPane } from "./invoice-list-pane"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import { loadInvoiceList, type ListParams } from "./invoice-list-data"
import { getInvoiceDueSummary } from "@/app/actions/sales/invoices"
import { formatMoney } from "./invoice-status"

export const metadata = { title: "Invoices | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<ListParams> }) {
    const [list, due] = await Promise.all([loadInvoiceList(await searchParams), getInvoiceDueSummary()])
    const show = (n: number | null) => (n === null || !due.currency ? "—" : formatMoney(n, due.currency))
    return (
        <DocumentWorkspace listLabel="Invoice list" hasSelection={false} list={<InvoiceListPane {...list} />}>
            <section aria-labelledby="receivables-heading" className="mb-4 rounded-lg border bg-card p-4">
                <h2 id="receivables-heading" className="text-sm font-semibold">Payment due</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                    <div>
                        <dt className="text-xs text-muted-foreground">Overdue</dt>
                        <dd className={cn("text-base font-semibold tabular-nums", (due.overdue ?? 0) > 0 && "text-red-700 dark:text-red-400")}>{show(due.overdue)}</dd>
                    </div>
                    <div>
                        <dt className="text-xs text-muted-foreground">Due today</dt>
                        <dd className={cn("text-base font-semibold tabular-nums", (due.dueToday ?? 0) > 0 && "text-amber-700 dark:text-amber-400")}>{show(due.dueToday)}</dd>
                    </div>
                    <div>
                        <dt className="text-xs text-muted-foreground">Due within 30 days</dt>
                        <dd className="text-base font-semibold tabular-nums">{show(due.dueSoon)}</dd>
                    </div>
                </dl>
            </section>
            <div className="flex h-[calc(100dvh-15rem)] flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
                <FileText className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                <p className="text-lg font-semibold">Pick an invoice on the left to open it here</p>
                <p className="max-w-sm text-sm text-muted-foreground">You&apos;ll see the invoice as your customer does, with its payments and everything you can do with it.</p>
                <Button asChild><Link href="/sales/invoices/new"><Plus className="mr-1 h-4 w-4" /> New invoice</Link></Button>
            </div>
        </DocumentWorkspace>
    )
}
