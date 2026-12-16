/**
 * GET /api/credit-notes/[id]/pdf
 * The credit note as a PDF in the Standard layout (signed-in members with Sales access).
 */
import { NextResponse } from "next/server"
import { creditNoteAsInvoiceView } from "@/lib/quote-view"
import { renderInvoicePdf } from "@/lib/pdf/renderInvoicePdf"
import { getTenantId } from "@/lib/get-tenant-id"
import { isUuid } from "@/lib/utils"

export const dynamic = "force-dynamic"

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // No Sales access (or signed out): say so, not a server error
  let tenantId: string
  try {
    tenantId = await getTenantId("sales")
  } catch {
    return NextResponse.json({ error: "You don't have access to this document" }, { status: 403 })
  }
  const note = isUuid(id) ? await creditNoteAsInvoiceView(tenantId, id) : null
  if (!note) return NextResponse.json({ error: "Credit note not found" }, { status: 404 })

  const buffer = await renderInvoicePdf(note, "CLASSIC")
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Credit-Note-${note.invoice_number.replace(/[^\w.-]+/g, "_")}.pdf"`,
      "Content-Length": String(buffer.byteLength),
    },
  })
}
