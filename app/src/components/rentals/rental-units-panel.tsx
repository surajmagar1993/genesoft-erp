import { getRentalInvoiceUnits } from "@/app/actions/rental-invoices"
import { getRentalDeposits } from "@/app/actions/rental-deposits"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { RentalUnitsCard } from "./rental-units-card"
import { RentalDepositsCard } from "./rental-deposits-card"

/** Server part of the rental cards: the units of a rental invoice and, once issued, its deposits (nothing for other invoices) */
export async function RentalUnitsPanel({ invoice, basePath }: { invoice: InvoiceDB; basePath: string }) {
    if (invoice.kind !== "RENTAL" && invoice.kind !== "RENTAL_CHARGES") return null
    const issued = invoice.status !== "DRAFT" && invoice.status !== "CANCELLED"
    const rental = invoice.kind === "RENTAL"
    const [res, deposits] = await Promise.all([
        rental ? getRentalInvoiceUnits(invoice.id) : null,
        rental && issued ? getRentalDeposits(invoice.id) : null,
    ])
    const data = res?.success ? res.data : null
    return (
        <>
            <RentalUnitsCard invoiceId={invoice.id} invoiceNumber={invoice.invoice_number} kind={invoice.kind} issued={issued} data={data} basePath={basePath} />
            {deposits?.success && <RentalDepositsCard invoiceId={invoice.id} currency={invoice.currency_code} data={deposits.data} />}
        </>
    )
}
