"use client"

import type { QuoteDB } from "@/app/actions/sales/quotes"
import { deleteQuotes, markQuotesSent } from "@/app/actions/sales/quotes"
import { DocumentListPane, type DocRow } from "@/components/documents/document-list-pane"
import { formatDocDate, formatMoney } from "../invoices/invoice-status"
import { QUOTE_STATUS, daysPastValidity } from "./quote-status"
import { QUOTE_VIEWS } from "./quote-list-data"

interface Props {
    quotes: QuoteDB[]
    total: number
    page: number
    pageSize: number
    selectedId?: string
}

/** The quote list down the left side; picking one opens it beside the list */
export function QuoteListPane({ quotes, total, page, pageSize, selectedId }: Props) {
    const rows: DocRow[] = quotes.map((q) => {
        const status = QUOTE_STATUS[q.status] ?? QUOTE_STATUS.DRAFT
        const late = daysPastValidity(q.valid_until, q.status)
        return {
            id: q.id,
            title: q.customer_name,
            amount: formatMoney(Number(q.total || 0), q.currency_code),
            subtitle: `${q.quote_number} · ${formatDocDate(q.quote_date)}`,
            status: late ? { label: "Expired", tone: "warning" } : status,
            note: late ? { text: `Validity ended ${late} day${late === 1 ? "" : "s"} ago`, tone: "warning" } : undefined,
            csv: {
                "Quote #": q.quote_number,
                Date: q.quote_date?.slice(0, 10) ?? "",
                "Valid until": q.valid_until?.slice(0, 10) ?? "",
                Customer: q.customer_name,
                Status: status.label,
                Currency: q.currency_code,
                Total: Number(q.total || 0),
            },
        }
    })

    return (
        <DocumentListPane
            title="Quotes"
            itemLabel="Quote"
            basePath="/sales/quotes"
            rows={rows}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={[...QUOTE_VIEWS]}
            searchLabel="Search quotes"
            searchPlaceholder="Search number or customer"
            newHref="/sales/quotes/new"
            csvName="quotes"
            bulkActions={[
                { key: "sent", label: "Mark as sent", doneLabel: "marked as sent", run: markQuotesSent },
                { key: "delete", label: "Delete", doneLabel: "deleted", run: deleteQuotes, confirm: "The selected quotes are deleted for good. A quote that became a sales order is kept.", destructive: true },
            ]}
        />
    )
}
