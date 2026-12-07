import { getUnitsOnRent } from "@/app/actions/rental-invoices"
import { getInvoiceTaxRegime } from "@/app/actions/sales/tax"
import { unwrap } from "@/lib/action-result"
import { isRecordId, isUuid } from "@/lib/utils"
import { ReturnForm } from "./return-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Receive units back | Genesoft ERP" }

/** Receive units back (RENTAL_INVOICES_PLAN.md Step 5); ?invoiceId= or ?customerId= picks the customer (nothing is ticked for you: a return can't be undone) */
export default async function ReceiveUnitsPage({ searchParams }: { searchParams: Promise<{ invoiceId?: string; customerId?: string }> }) {
    const { invoiceId, customerId } = await searchParams
    const [{ units, today }, regime] = await Promise.all([getUnitsOnRent().then(unwrap), getInvoiceTaxRegime()])
    const fromInvoice = invoiceId && isRecordId(invoiceId) ? units.find((u) => u.invoiceId === invoiceId) : undefined
    const presetCustomer = fromInvoice?.contactId ?? (customerId && isUuid(customerId) ? customerId : undefined)
    return (
        <ReturnForm
            units={units}
            today={today}
            currency={regime.currency}
            locale={regime.locale}
            presetCustomerId={presetCustomer}
        />
    )
}
