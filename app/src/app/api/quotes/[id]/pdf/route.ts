/**
 * GET /api/quotes/[id]/pdf
 * The quotation as a PDF in the Standard layout (signed-in members with Sales access).
 */
import { NextResponse } from "next/server"
import { getQuoteView } from "@/app/actions/sales/quotes"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"
import { getTenantId } from "@/lib/get-tenant-id"

export const dynamic = "force-dynamic"

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // No Sales access (or signed out): say so, not a server error
  try {
    await getTenantId("sales")
  } catch {
    return NextResponse.json({ error: "You don't have access to this document" }, { status: 403 })
  }
  const quote = await getQuoteView(id)
  if (!quote) return NextResponse.json({ error: "Quote not found" }, { status: 404 })

  const buffer = await renderInvoicePdf(quote, "CLASSIC")
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Quotation-${quote.invoice_number.replace(/[^\w.-]+/g, "_")}.pdf"`,
      "Content-Length": String(buffer.byteLength),
    },
  })
}
