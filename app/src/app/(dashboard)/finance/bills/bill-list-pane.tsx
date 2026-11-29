"use client"

import { deleteDraftBills, type BillListRow } from "@/app/actions/finance/bills"
import { DocumentListPane, type DocRow } from "@/components/documents/document-list-pane"
import { roundMoney } from "@/lib/gst-engine"
import { formatDocDate, formatMoney } from "../../sales/invoices/invoice-status"
import { BILL_STATUS, billDaysOverdue } from "./bill-status"
import { BILL_VIEWS } from "./bill-list-data"

interface Props {
    bills: BillListRow[]
    total: number
    page: number
    pageSize: number
    selectedId?: string
}

/** The bill list down the left side; picking one opens it beside the list */
export function BillListPane({ bills, total, page, pageSize, selectedId }: Props) {
    const rows: DocRow[] = bills.map((b) => {
        const status = BILL_STATUS[b.status] ?? BILL_STATUS.DRAFT
        const late = billDaysOverdue(b.due_date, b.status)
        const balance = Math.max(0, roundMoney(Number(b.total || 0) - b.amount_paid))
        const supplier = b.contact?.display_name ?? "—"
        return {
            id: b.id,
            title: supplier,
            amount: formatMoney(Number(b.total || 0), b.currency_code),
            subtitle: `${b.bill_number} · ${formatDocDate(b.bill_date)}`,
            status: late ? { label: "Overdue", tone: "danger" } : status,
            note: late
                ? { text: `Overdue by ${late} day${late === 1 ? "" : "s"} · ${formatMoney(balance, b.currency_code)} due`, tone: "danger" }
                : b.status === "PARTIALLY_PAID" ? { text: `${formatMoney(balance, b.currency_code)} due`, tone: "warning" } : undefined,
            csv: {
                "Bill #": b.bill_number,
                Date: b.bill_date?.slice(0, 10) ?? "",
                "Due date": b.due_date?.slice(0, 10) ?? "",
                Supplier: supplier,
                Status: status.label,
                Currency: b.currency_code,
                Total: Number(b.total || 0),
                "Balance due": balance,
            },
        }
    })

    return (
        <DocumentListPane
            title="Bills"
            itemLabel="Bill"
            basePath="/finance/bills"
            rows={rows}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={[...BILL_VIEWS]}
            searchLabel="Search bills"
            searchPlaceholder="Search bill number or supplier"
            newHref="/finance/bills/new"
            csvName="bills"
            bulkActions={[
                { key: "delete", label: "Delete drafts", doneLabel: "deleted", run: deleteDraftBills, confirm: "The selected draft bills are deleted for good. Bills that aren't drafts are kept.", destructive: true },
            ]}
        />
    )
}
