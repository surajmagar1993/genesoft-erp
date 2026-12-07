"use client"

import Link from "next/link"
import { Palette } from "lucide-react"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { deleteDraftInvoices, markInvoicesSent } from "@/app/actions/sales/invoices"
import { Button } from "@/components/ui/button"
import { roundMoney } from "@/lib/gst-engine"
import { DocumentListPane, type DocRow } from "@/components/documents/document-list-pane"
import { INVOICE_STATUS, INVOICE_TONE, daysOverdue, formatDocDate, formatMoney } from "./invoice-status"
import { INVOICE_VIEWS, UNPAID } from "./invoice-list-data"

interface Props {
    invoices: InvoiceDB[]
    total: number
    page: number
    pageSize: number
    /** The invoice open on the right, if any */
    selectedId?: string
}

/** One invoice as a list row (shared with the rental invoice list) */
export function invoiceRow(inv: InvoiceDB): DocRow {
    const status = INVOICE_STATUS[inv.status] ?? INVOICE_STATUS.DRAFT
    // Proformas aren't owed: no balance or overdue note (as the summary strip)
    const owed = inv.type !== "PROFORMA" && UNPAID.includes(inv.status)
    const late = owed ? daysOverdue(inv.valid_until, inv.status) : 0
    const amount = formatMoney(Number(inv.total || 0), inv.currency_code)
    const balance = owed ? Math.max(0, roundMoney(Number(inv.total || 0) - (inv.amount_paid ?? 0))) : 0
    const due = formatMoney(balance, inv.currency_code)
    return {
        id: inv.id,
        title: inv.customer_name,
        amount,
        subtitle: `${inv.invoice_number} · ${formatDocDate(inv.invoice_date)}${inv.type === "PROFORMA" ? " · Proforma" : ""}${kindNote(inv)}`,
        status: { label: late ? "Overdue" : status.label, tone: late ? "danger" : INVOICE_TONE[inv.status] ?? "muted" },
        note: late
            ? { text: `Overdue by ${late} day${late === 1 ? "" : "s"} · ${due} due`, tone: "danger" }
            : inv.status === "PARTIALLY_PAID" ? { text: `${due} due`, tone: "warning" } : undefined,
        csv: {
            "Invoice #": inv.invoice_number,
            Date: inv.invoice_date?.slice(0, 10) ?? "",
            "Due date": inv.valid_until?.slice(0, 10) ?? "",
            Customer: inv.customer_name,
            Status: status.label,
            Currency: inv.currency_code,
            Total: Number(inv.total || 0),
            "Balance due": balance,
        },
    }
}

/** Rental invoices say so in the list, with their period */
const kindNote = (inv: InvoiceDB) =>
    inv.kind === "RENTAL_CHARGES" ? " · Rental charges"
    : inv.kind === "RENTAL" ? ` · Rental${inv.rental_from && inv.rental_to ? ` ${formatDocDate(inv.rental_from)} – ${formatDocDate(inv.rental_to)}` : ""}`
    : ""

/** The invoice list down the left side; picking one opens it beside the list and keeps the view and filters */
export function InvoiceListPane({ invoices, total, page, pageSize, selectedId }: Props) {
    const rows = invoices.map(invoiceRow)

    return (
        <DocumentListPane
            title="Invoices"
            itemLabel="Invoice"
            basePath="/sales/invoices"
            rows={rows}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={[...INVOICE_VIEWS]}
            filters={[{ key: "type", label: "Filter by type", allLabel: "All types", options: [{ value: "TAX_INVOICE", label: "Tax invoices" }, { value: "PROFORMA", label: "Proforma" }] }]}
            searchLabel="Search invoices"
            searchPlaceholder="Search number or customer"
            newHref="/sales/invoices/new"
            headerActions={
                <Button asChild variant="outline" size="icon" className="h-9 w-9" aria-label="Invoice templates">
                    <Link href="/sales/invoices/templates"><Palette className="h-4 w-4" aria-hidden="true" /></Link>
                </Button>
            }
            csvName="invoices"
            bulkActions={[
                { key: "sent", label: "Mark as sent", doneLabel: "marked as sent", run: markInvoicesSent, confirm: "The selected drafts become sent invoices (no email goes out): they are added to each customer's statement and to your books. Invoices that aren't drafts are left as they are." },
                { key: "delete", label: "Delete drafts", doneLabel: "deleted", run: deleteDraftInvoices, confirm: "The selected drafts are deleted for good. Invoices that aren't drafts are left as they are.", destructive: true },
            ]}
        />
    )
}
