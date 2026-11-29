import { getCreditNoteFormLookups, getCreditNotePreset } from "@/app/actions/sales/credit-notes"
import { getInvoiceTaxRegime } from "@/app/actions/sales/tax"
import { getTenantManagerId } from "@/lib/get-tenant-id"
import { NewCreditNoteForm } from "./new-credit-note-form"

export const dynamic = "force-dynamic"

export const metadata = { title: "New Credit Note | Genesoft ERP" }

/** Issue a credit note (?customerId= / ?invoiceId= pick them in advance); managers only, as on the server */
export default async function NewCreditNotePage({ searchParams }: { searchParams: Promise<{ customerId?: string; invoiceId?: string }> }) {
    const { customerId, invoiceId } = await searchParams
    // Same check as createCreditNote (manager role, or Full access to Sales)
    const canIssue = await getTenantManagerId("sales").then(() => true, () => false)
    if (!canIssue) {
        return <p className="mx-auto max-w-xl rounded-lg border bg-card p-6 text-sm">Only managers and admins can issue credit notes. Ask one of them to issue it, or to change your role.</p>
    }
    const [lookups, regime, preset] = await Promise.all([getCreditNoteFormLookups(), getInvoiceTaxRegime(), getCreditNotePreset(customerId, invoiceId)])
    // A customer or invoice from the link that isn't in the lists is added to them
    if (preset.customer && !lookups.customers.some((c) => c.id === preset.customer!.id)) lookups.customers.unshift(preset.customer)
    if (preset.invoice && !lookups.invoices.some((i) => i.id === preset.invoice!.id)) lookups.invoices.unshift(preset.invoice)
    return <NewCreditNoteForm lookups={lookups} regime={regime} initialContactId={preset.customer?.id ?? ""} initialInvoiceId={preset.invoice?.id ?? ""} />
}
