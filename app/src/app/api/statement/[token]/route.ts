/**
 * GET /api/statement/[token]
 * A customer statement shared by link (no sign-in): the token is signed and expires (src/lib/statement-share.ts).
 */
import { NextResponse } from "next/server"
import { verifyStatementToken } from "@/lib/statement-share"
import { customerStatementDocument } from "@/lib/customer-statement"
import { renderStatementPdf, statementPdfResponse } from "@/lib/pdf/StatementPdf"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const share = verifyStatementToken(token)
  const gone = () => NextResponse.json({ error: "This statement link has expired or isn't valid. Ask for a new one." }, { status: 404 })
  if (!share) return gone()
  // A suspended or closed business's links stop working
  const tenant = await prisma.tenant.findUnique({ where: { id: share.tenantId }, select: { isActive: true } })
  if (!tenant?.isActive) return gone()
  const doc = await customerStatementDocument(share.tenantId, share.contactId, share.from, share.to)
  if (!doc) return gone()
  const res = statementPdfResponse(await renderStatementPdf(doc), doc.customer.name, "inline")
  res.headers.set("X-Robots-Tag", "noindex")
  return res
}
