import { Resend } from "resend"
import { emailDetailsTable, wrapBusinessEmailHtml } from "@/lib/email-template-engine"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"
import { isOwnStorageUrl } from "@/lib/storage"
import { formatCurrency } from "@/lib/utils"
import type { InvoiceDB } from "@/app/actions/sales/invoices"

/**
 * Emails a quote, sales order or credit note (in the Standard layout, as a PDF) to its customer, from the business
 * (their name and logo, replies to their address). Throws a message for the user when it can't send.
 */
export async function emailSalesDocument(doc: InvoiceDB, opts: { label: string; intro: string; /** Leave out for documents without a due date (credit notes) */ dueLabel?: string; /** e.g. the invoice a credit note is for */ extraRows?: [string, string][]; files?: { filename: string; content: Buffer }[] }): Promise<{ to: string }> {
    const to = doc.customer_email?.trim()
    if (!to) throw new Error("The customer has no email address")
    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey || !process.env.RESEND_DOMAIN) throw new Error("Email isn't set up yet")

    const pdf = await renderInvoicePdf(doc, "CLASSIC")
    const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
    const supplierName = doc.tenants?.name || "Your supplier"
    const fromName = supplierName.replace(/["<>\r\n]/g, "").trim() || opts.label
    const businessEmail = String(doc.tenants?.email || "").trim()
    const replyTo = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(businessEmail) ? businessEmail : undefined
    const logo = doc.tenants?.logo_url && isOwnStorageUrl(doc.tenants.logo_url, "tenant-logos") ? doc.tenants.logo_url : null
    const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(doc.locale || "en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }) : "—")

    const { error } = await new Resend(apiKey).emails.send({
        from: `"${fromName}" <invoices@${process.env.RESEND_DOMAIN}>`,
        to: [to],
        ...(replyTo ? { replyTo } : {}),
        subject: `${opts.label} ${doc.invoice_number} from ${supplierName}`,
        html: wrapBusinessEmailHtml({
            businessName: supplierName,
            logoUrl: logo,
            title: `${opts.label} ${doc.invoice_number}`,
            bodyContent: `<p style="margin:0 0 12px">Dear ${esc(doc.customer_name)},</p>
<p style="margin:0 0 12px">${esc(opts.intro)}</p>
${emailDetailsTable([[`${opts.label} number`, String(doc.invoice_number)], ["Date", day(doc.invoice_date)], ...(opts.dueLabel ? [[opts.dueLabel, day(doc.valid_until)] as [string, string]] : []), ...(opts.extraRows ?? []), ["Total", formatCurrency(Number(doc.total ?? 0), doc.currency_code)]], true)}
<p style="margin:0 0 20px;font-size:13px;color:#6B6560">${replyTo ? "If you have any questions, just reply to this email." : `If you have any questions, please contact ${esc(supplierName)}.`}</p>
<p style="margin:0">Regards,<br><strong>${esc(supplierName)}</strong></p>`,
        }),
        attachments: [{ filename: `${opts.label.replace(/\s+/g, "_")}-${doc.invoice_number}.pdf`, content: pdf }, ...(opts.files ?? [])],
    })
    if (error) throw new Error(`The email couldn't be sent: ${error.message}`)
    return { to }
}
