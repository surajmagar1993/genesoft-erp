"use client"

import type { VendorCreditListRow } from "@/app/actions/finance/vendor-credits"
import { DocumentListPane, type DocRow } from "@/components/documents/document-list-pane"
import { useRole } from "@/components/auth/role-context"
import { formatDocDate, formatMoney } from "../../sales/invoices/invoice-status"
import { VENDOR_CREDIT_STATUS } from "./vendor-credit-status"
import { VENDOR_CREDIT_VIEWS } from "./vendor-credit-list-data"

/** Vendor credits down the left side; picking one opens it beside the list */
export function VendorCreditListPane({ credits, total, page, pageSize, selectedId }: { credits: VendorCreditListRow[]; total: number; page: number; pageSize: number; selectedId?: string }) {
    const canCreate = useRole().can("MANAGER")
    const rows: DocRow[] = credits.map((c) => {
        const status = VENDOR_CREDIT_STATUS[c.status] ?? VENDOR_CREDIT_STATUS.OPEN
        return {
            id: c.id,
            title: c.vendor,
            amount: formatMoney(c.total, c.currency),
            subtitle: [c.number, formatDocDate(c.date), c.vendorReference ? `their ref ${c.vendorReference}` : ""].filter(Boolean).join(" · "),
            status,
            note: c.status === "OPEN" && c.remaining < c.total ? { text: `${formatMoney(c.remaining, c.currency)} left to use`, tone: "info" } : undefined,
            csv: { "Credit #": c.number, Date: c.date, Vendor: c.vendor, "Vendor reference": c.vendorReference ?? "", Status: status.label, Currency: c.currency, Total: c.total, "Credit left": c.remaining },
        }
    })
    return (
        <DocumentListPane
            title="Vendor credits"
            itemLabel="Vendor credit"
            basePath="/finance/vendor-credits"
            rows={rows}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={[...VENDOR_CREDIT_VIEWS]}
            searchLabel="Search vendor credits"
            searchPlaceholder="Search number, vendor or their reference"
            newHref={canCreate ? "/finance/vendor-credits/new" : undefined}
            csvName="vendor-credits"
        />
    )
}
