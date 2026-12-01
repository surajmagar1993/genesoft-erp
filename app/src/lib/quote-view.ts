import { prisma } from "@/lib/prisma"
import { buildInvoiceLines, contactPlaceOfSupply } from "@/lib/invoice-lines"
import { mapPrismaInvoiceToDB, type InvoiceWithRelations } from "@/lib/invoice-mapper"
import { roundMoney } from "@/lib/gst-engine"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import type { Contact, Prisma, Tenant } from "@prisma/client"

/** A quote or sales order with what the layout needs */
interface SalesDocument {
    id: string
    number: string
    status: string
    date: Date
    due: Date | null
    currencyCode: string
    subtotal: Prisma.Decimal | number
    taxAmount: Prisma.Decimal | number
    total: Prisma.Decimal | number
    discount: Prisma.Decimal | number
    discountType: string
    notes: string | null
    terms: string | null
    reference: string | null
    /** The quote an order came from */
    quotationNumber?: string
    customerName: string
    customerEmail: string
    contactId: string | null
    contact: Contact | null
    salespersonId?: string | null
    salesperson?: { fullName: string | null; email: string } | null
    tenant: Tenant
    items: { productName: string; description: string | null; qty: Prisma.Decimal | number; unitPrice: Prisma.Decimal | number; taxPercent: Prisma.Decimal | number; discount?: Prisma.Decimal | number; discountType?: string }[]
    createdAt: Date
    updatedAt: Date
}

/**
 * A quote or sales order shown, printed and emailed in the Standard invoice layout (its own title and
 * labels, no payment rows). The tax per line is worked out as when it is turned into an invoice; the
 * totals are the document's saved ones. Callers check the tenant first.
 */
async function salesDocumentView(tenantId: string, kind: "quote" | "order", d: SalesDocument): Promise<InvoiceDB> {
    const placeOfSupply = contactPlaceOfSupply(d.contact)
    const lines = d.items.map((i) => ({
        description: i.description?.trim() ? `${i.productName} — ${i.description}` : i.productName,
        quantity: Number(i.qty),
        unitPrice: Number(i.unitPrice),
        taxRate: Number(i.taxPercent),
        discount: Number(i.discount || 0),
        discountType: i.discountType,
    }))
    const built = lines.length
        ? await buildInvoiceLines(tenantId, lines, placeOfSupply, { discount: Number(d.discount || 0), discountType: d.discountType })
        : { items: [], discount: 0 }

    const asInvoice = {
        id: d.id,
        tenantId,
        contactId: d.contactId,
        invoiceNumber: d.number,
        type: "TAX_INVOICE",
        status: d.status,
        invoiceDate: d.date,
        dueDate: d.due,
        currencyCode: d.currencyCode,
        subtotal: d.subtotal,
        taxAmount: d.taxAmount,
        total: d.total,
        discount: roundMoney(Number(built.discount || 0)),
        placeOfSupply,
        notes: d.notes,
        terms: d.terms,
        billTo: { name: d.customerName, email: d.customerEmail, gstin: d.contact?.gstin || "", reference: d.reference || "", quotationNumber: d.quotationNumber || "" },
        items: built.items.map((it, i) => ({ ...it, id: `${d.id}-${i}`, invoiceId: d.id })),
        contact: d.contact,
        salespersonId: d.salespersonId ?? null,
        salesperson: d.salesperson ?? null,
        tenant: d.tenant,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
    } as unknown as InvoiceWithRelations

    return {
        ...mapPrismaInvoiceToDB(asInvoice),
        doc_kind: kind,
        invoice_title: kind === "quote" ? "Quotation" : "Sales Order",
        template_id: "CLASSIC",
        // Nothing invoice-only: no payment terms, payments, declaration or ZATCA QR
        payment_terms: "",
        amount_paid: undefined,
        declaration: "",
        zatca_tlv: null,
    }
}

/** A quotation in the Standard layout (titled "Quotation") */
export async function quoteAsInvoiceView(tenantId: string, id: string): Promise<InvoiceDB | null> {
    const q = await prisma.quote.findFirst({ where: { id, tenantId }, include: { items: true, contact: true, tenant: true, salesperson: { select: { fullName: true, email: true } } } })
    if (!q) return null
    return salesDocumentView(tenantId, "quote", {
        ...q, number: q.quoteNumber, date: q.quoteDate, due: q.validUntil, terms: q.termsAndConditions,
    })
}

/** A sales order in the Standard layout (titled "Sales Order"; its expected date as the due date) */
export async function orderAsInvoiceView(tenantId: string, id: string): Promise<InvoiceDB | null> {
    const o = await prisma.salesOrder.findFirst({ where: { id, tenantId }, include: { items: true, contact: true, tenant: true, quote: { select: { quoteNumber: true } }, salesperson: { select: { fullName: true, email: true } } } })
    if (!o) return null
    const quotationNumber = o.quote?.quoteNumber || ""
    return salesDocumentView(tenantId, "order", {
        ...o, number: o.orderNumber, date: o.orderDate, due: o.expectedDate, terms: o.termsAndConditions, quotationNumber,
        // Older orders made from a quote stored the quote number as their reference: it isn't the customer's P.O.
        reference: o.reference && o.reference !== quotationNumber ? o.reference : null,
    })
}
