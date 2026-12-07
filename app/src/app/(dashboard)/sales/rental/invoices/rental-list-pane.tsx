"use client"

import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { deleteDraftInvoices, markInvoicesSent } from "@/app/actions/sales/invoices"
import { DocumentListPane } from "@/components/documents/document-list-pane"
import { invoiceRow } from "../../invoices/invoice-list-pane"
import { RENTAL_VIEWS } from "./rental-list-data"

interface Props {
    invoices: InvoiceDB[]
    total: number
    page: number
    pageSize: number
    selectedId?: string
}

/** Rental invoices down the left side (Sales → Rentals), like the invoice list */
export function RentalInvoiceListPane({ invoices, total, page, pageSize, selectedId }: Props) {
    return (
        <DocumentListPane
            title="Rental invoices"
            itemLabel="Rental invoice"
            basePath="/sales/rental/invoices"
            rows={invoices.map(invoiceRow)}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={[...RENTAL_VIEWS]}
            searchLabel="Search rental invoices"
            searchPlaceholder="Search number or customer"
            newHref="/sales/rental/invoices/new"
            csvName="rental-invoices"
            bulkActions={[
                { key: "sent", label: "Mark as sent", doneLabel: "marked as sent", run: markInvoicesSent, confirm: "The selected drafts are issued (no email goes out): their units go out on rent and leave stock, and the invoices go on each customer's statement and in your books. Invoices that aren't drafts are left as they are." },
                { key: "delete", label: "Delete drafts", doneLabel: "deleted", run: deleteDraftInvoices, confirm: "The selected drafts are deleted for good. Invoices that aren't drafts are left as they are.", destructive: true },
            ]}
        />
    )
}
