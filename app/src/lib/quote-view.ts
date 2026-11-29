import { prisma } from "@/lib/prisma"
import { buildInvoiceLines, contactPlaceOfSupply } from "@/lib/invoice-lines"
import { mapPrismaInvoiceToDB, type InvoiceWithRelations } from "@/lib/invoice-mapper"
import { roundMoney } from "@/lib/gst-engine"
import type { InvoiceDB } from "@/app/actions/sales/invoices"

/**
 * A quotation shown, printed and emailed in the Standard invoice layout (titled "Quotation", with its
 * own labels and no payment rows). The tax per line is worked out the same way as when the quote is
 * turned into an invoice; the totals are the quote's saved ones. Callers check the tenant first.
 */
export async function quoteAsInvoiceView(tenantId: string, id: string): Promise<InvoiceDB | null> {
    const q = await prisma.quote.findFirst({ where: { id, tenantId }, include: { items: true, contact: true, tenant: true } })
    if (!q) return null

    const placeOfSupply = contactPlaceOfSupply(q.contact)
    const lines = q.items.map((i) => ({
        description: i.description?.trim() ? `${i.productName} — ${i.description}` : i.productName,
        quantity: Number(i.qty),
        unitPrice: Number(i.unitPrice),
        taxRate: Number(i.taxPercent),
    }))
    const built = lines.length
        ? await buildInvoiceLines(tenantId, lines, placeOfSupply, { discount: Number(q.discount || 0), discountType: q.discountType })
        : { items: [], discount: 0 }

    const asInvoice = {
        id: q.id,
        tenantId,
        contactId: q.contactId,
        invoiceNumber: q.quoteNumber,
        type: "TAX_INVOICE",
        status: q.status,
        invoiceDate: q.quoteDate,
        dueDate: q.validUntil,
        currencyCode: q.currencyCode,
        subtotal: q.subtotal,
        taxAmount: q.taxAmount,
        total: q.total,
        discount: roundMoney(Number(built.discount || 0)),
        placeOfSupply,
        notes: q.notes,
        terms: q.termsAndConditions,
        billTo: { name: q.customerName, email: q.customerEmail, gstin: q.contact?.gstin || "", reference: q.reference || "" },
        items: built.items.map((it, i) => ({ ...it, id: `${q.id}-${i}`, invoiceId: q.id })),
        contact: q.contact,
        tenant: q.tenant,
        createdAt: q.createdAt,
        updatedAt: q.updatedAt,
    } as unknown as InvoiceWithRelations

    return {
        ...mapPrismaInvoiceToDB(asInvoice),
        doc_kind: "quote",
        invoice_title: "Quotation",
        template_id: "CLASSIC",
        // Nothing invoice-only on a quotation: no payment terms, payments, declaration or ZATCA QR
        payment_terms: "",
        amount_paid: undefined,
        declaration: "",
        zatca_tlv: null,
    }
}
