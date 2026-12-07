import { getRentalInvoiceUnits } from "@/app/actions/rental-invoices"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { RentalUnitsCard } from "./rental-units-card"

/** Server part of the rental units card: loads the units of a rental invoice (nothing for other invoices) */
export async function RentalUnitsPanel({ invoice, basePath }: { invoice: InvoiceDB; basePath: string }) {
    if (invoice.kind !== "RENTAL" && invoice.kind !== "RENTAL_CHARGES") return null
    const issued = invoice.status !== "DRAFT" && invoice.status !== "CANCELLED"
    const res = invoice.kind === "RENTAL" ? await getRentalInvoiceUnits(invoice.id) : null
    const data = res?.success ? res.data : null
    return <RentalUnitsCard invoiceId={invoice.id} invoiceNumber={invoice.invoice_number} kind={invoice.kind} issued={issued} data={data} basePath={basePath} />
}
