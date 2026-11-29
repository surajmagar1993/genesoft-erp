"use client"

import type { CreditNoteListRow } from "@/app/actions/sales/credit-notes"
import { DocumentListPane, type DocRow } from "@/components/documents/document-list-pane"
import { useRole } from "@/components/auth/role-context"
import { formatDocDate, formatMoney } from "../invoices/invoice-status"
import { CREDIT_NOTE_REASON, CREDIT_NOTE_STATUS } from "./credit-note-status"
import { CREDIT_NOTE_VIEWS } from "./credit-note-list-data"

interface Props {
    creditNotes: CreditNoteListRow[]
    total: number
    page: number
    pageSize: number
    selectedId?: string
}

/** The credit note list down the left side; picking one opens it beside the list */
export function CreditNoteListPane({ creditNotes, total, page, pageSize, selectedId }: Props) {
    // Issuing a credit note is for managers (createCreditNote)
    const canIssue = useRole().can("MANAGER")
    const rows: DocRow[] = creditNotes.map((cn) => {
        const status = CREDIT_NOTE_STATUS[cn.status] ?? CREDIT_NOTE_STATUS.ISSUED
        const left = cn.status === "ISSUED" && cn.remainingBalance > 0 && cn.remainingBalance < cn.total
        return {
            id: cn.id,
            title: cn.contactName,
            amount: formatMoney(cn.total, cn.currencyCode),
            subtitle: [cn.creditNoteNumber, formatDocDate(cn.issueDate), cn.invoiceNumber ? `for ${cn.invoiceNumber}` : ""].filter(Boolean).join(" · "),
            status,
            note: left ? { text: `${formatMoney(cn.remainingBalance, cn.currencyCode)} left to use`, tone: "info" } : undefined,
            csv: {
                "Credit note #": cn.creditNoteNumber,
                Date: cn.issueDate.slice(0, 10),
                Customer: cn.contactName,
                Invoice: cn.invoiceNumber ?? "",
                Reason: CREDIT_NOTE_REASON[cn.reason] ?? cn.reason,
                Status: status.label,
                Currency: cn.currencyCode,
                Total: cn.total,
                "Credit left": cn.remainingBalance,
            },
        }
    })

    return (
        <DocumentListPane
            title="Credit notes"
            itemLabel="Credit note"
            basePath="/sales/credit-notes"
            rows={rows}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={[...CREDIT_NOTE_VIEWS]}
            searchLabel="Search credit notes"
            searchPlaceholder="Search number, customer or invoice"
            newHref={canIssue ? "/sales/credit-notes/new" : undefined}
            csvName="credit-notes"
        />
    )
}
