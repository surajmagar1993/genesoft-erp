import { getCreditNoteFormLookups } from "@/app/actions/sales/credit-notes"
import { getInvoiceTaxRegime } from "@/app/actions/sales/tax"
import { NewCreditNoteForm } from "./new-credit-note-form"

export const dynamic = "force-dynamic"

export const metadata = { title: "New Credit Note | Genesoft ERP" }

/** Issue a credit note (?customerId= / ?invoiceId= pick them in advance) */
export default async function NewCreditNotePage({ searchParams }: { searchParams: Promise<{ customerId?: string; invoiceId?: string }> }) {
    const [lookups, regime, { customerId, invoiceId }] = await Promise.all([getCreditNoteFormLookups(), getInvoiceTaxRegime(), searchParams])
    const invoice = lookups.invoices.find((i) => i.id === invoiceId)
    const contactId = invoice?.contactId ?? (lookups.customers.some((c) => c.id === customerId) ? customerId! : "")
    return <NewCreditNoteForm lookups={lookups} regime={regime} initialContactId={contactId} initialInvoiceId={invoice?.id ?? ""} />
}
