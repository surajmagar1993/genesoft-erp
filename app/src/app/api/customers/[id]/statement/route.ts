/**
 * GET /api/customers/[id]/statement?from=yyyy-mm-dd&to=yyyy-mm-dd
 * The customer's statement of account as a PDF (signed-in members with Sales or Finance access).
 */
import { NextResponse } from "next/server"
import { getTenantId } from "@/lib/get-tenant-id"
import { isUuid } from "@/lib/utils"
import { customerStatementDocument } from "@/lib/customer-statement"
import { renderStatementPdf, statementPdfResponse } from "@/lib/pdf/StatementPdf"

export const dynamic = "force-dynamic"

const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "")

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let tenantId: string
  try {
    // The statement lists invoices, payments and amounts: Sales or Finance, not CRM alone
    tenantId = await getTenantId(["sales", "finance"])
  } catch {
    return NextResponse.json({ error: "You don't have access to this statement" }, { status: 403 })
  }
  const url = new URL(req.url)
  const doc = isUuid(id) ? await customerStatementDocument(tenantId, id, day(url.searchParams.get("from")), day(url.searchParams.get("to"))) : null
  if (!doc) return NextResponse.json({ error: "Customer not found" }, { status: 404 })
  return statementPdfResponse(await renderStatementPdf(doc), doc.customer.name, "attachment")
}
