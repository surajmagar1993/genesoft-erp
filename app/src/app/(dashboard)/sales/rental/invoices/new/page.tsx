import { getContacts, getContactById } from "@/app/actions/crm/contacts"
import { getInvoiceTaxRegime } from "@/app/actions/sales/tax"
import { getRentalInvoiceFormData } from "@/app/actions/rental-invoices"
import { unwrap } from "@/lib/action-result"
import { isUuid } from "@/lib/utils"
import { RentalInvoiceForm } from "./rental-invoice-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "New rental invoice | Genesoft ERP" }

export default async function NewRentalInvoicePage({ searchParams }: { searchParams: Promise<{ customerId?: string }> }) {
    const { customerId } = await searchParams
    const [data, regime, contacts] = await Promise.all([
        getRentalInvoiceFormData().then(unwrap),
        getInvoiceTaxRegime(),
        getContacts(1, 500).then((r) => r.data),
    ])
    // A customer from "New transaction" may be beyond the first 500
    const preset = customerId && isUuid(customerId) ? (contacts.find((c) => c.id === customerId) ?? (await getContactById(customerId))) : null
    const customers = (preset && !contacts.some((c) => c.id === preset.id) ? [preset, ...contacts] : contacts).map((c) => ({
        id: c.id,
        name: c.display_name,
        email: c.email,
        paymentTerms: c.payment_terms ?? null,
    }))
    return <RentalInvoiceForm customers={customers} presetCustomerId={preset?.id} options={data.options} nextNumber={data.nextNumber} today={data.today} regime={regime} />
}
