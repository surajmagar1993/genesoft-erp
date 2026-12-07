import { NextResponse } from "next/server"
import { getTenantId } from "@/lib/get-tenant-id"
import { buildTallyExport, saveIssuedTallyNames } from "@/lib/tally-export"
import { tallyMastersXml, tallyVouchersXml } from "@/lib/tally-xml"
import { logTenantAudit } from "@/lib/tenant-audit"
import { isUserMessage } from "@/lib/safe-action"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/**
 * GET /api/finance/tally-export?part=masters|vouchers&from=YYYY-MM-DD&to=YYYY-MM-DD
 * TallyPrime XML of the period (Finance view access, PHASE7_PLAN.md). Each download is in the activity log.
 */
export async function GET(req: Request) {
    const url = new URL(req.url)
    const part = url.searchParams.get("part")
    const from = url.searchParams.get("from") ?? ""
    const to = url.searchParams.get("to") ?? ""
    if (part !== "masters" && part !== "vouchers") return NextResponse.json({ error: "Choose masters or vouchers" }, { status: 400 })

    let tenantId: string
    try {
        tenantId = await getTenantId("finance")
    } catch (error) {
        // No access is a message for the user; anything else (database down) is reported as an error
        if (isUserMessage(error)) return NextResponse.json({ error: error.message }, { status: 403 })
        throw error
    }
    try {
        const data = await buildTallyExport(tenantId, from, to)
        const xml = part === "masters" ? tallyMastersXml(data.ledgers) : tallyVouchersXml(data.vouchers)
        // From now on these ledgers keep this name in later exports, even after a rename
        await saveIssuedTallyNames(tenantId, data.newNames)
        await logTenantAudit(tenantId, "TALLY_EXPORT", {
            metadata: { part, from, to, ledgers: data.summary.ledgers, vouchers: data.vouchers.length },
        })
        return new Response(xml, {
            headers: {
                "Content-Type": "application/xml; charset=utf-8",
                "Content-Disposition": `attachment; filename="tally-${part === "masters" ? "masters" : "transactions"}-${from}-to-${to}.xml"`,
                "Cache-Control": "no-store",
            },
        })
    } catch (error) {
        if (isUserMessage(error)) return NextResponse.json({ error: error.message }, { status: 400 })
        throw error
    }
}
