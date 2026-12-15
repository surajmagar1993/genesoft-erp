"use client"

import type { RentalCustomerRow } from "@/lib/rental-customers"
import { DocumentListPane, type DocRow } from "@/components/documents/document-list-pane"
import { formatDocDate, formatMoney } from "../../invoices/invoice-status"
import { RENTAL_CUSTOMER_VIEWS } from "./customer-list-data"

interface Props {
    customers: RentalCustomerRow[]
    total: number
    page: number
    pageSize: number
    selectedId?: string
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

function row(c: RentalCustomerRow): DocRow {
    const due = c.due.map((d) => formatMoney(d.amount, d.currency)).join(" + ")
    return {
        id: c.contactId,
        title: c.name,
        amount: due || "Nothing due",
        subtitle: `${plural(c.openInvoices, "unpaid invoice")} · last ${formatDocDate(c.lastInvoiceDate)}`,
        status: c.unitsOnRent ? { label: `${plural(c.unitsOnRent, "unit")} on rent`, tone: "info" } : { label: "Nothing on rent", tone: "muted" },
        csv: { Customer: c.name, "Units on rent": c.unitsOnRent, "Unpaid rental invoices": c.openInvoices, "Balance due": due, "Last rental invoice": c.lastInvoiceDate },
    }
}

/** Rental customers down the left side (Sales → Rentals → Rental customers) */
export function RentalCustomerListPane({ customers, total, page, pageSize, selectedId }: Props) {
    return (
        <DocumentListPane
            title="Rental customers"
            itemLabel="Rental customer"
            basePath="/sales/rental/customers"
            rows={customers.map(row)}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={[...RENTAL_CUSTOMER_VIEWS]}
            searchLabel="Search rental customers"
            searchPlaceholder="Search customer name"
            newHref="/sales/rental/invoices/new"
            csvName="rental-customers"
        />
    )
}
