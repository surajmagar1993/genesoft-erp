import { prisma } from "@/lib/prisma"
import { getTenantId } from "@/lib/get-tenant-id"
import { listLetterRequests } from "@/app/actions/hr/letter-requests"
import { canManageHR } from "../settings/leave-types/can-manage"
import { LetterRequestsTable } from "./requests-table"

export const dynamic = "force-dynamic"
export const metadata = { title: "Letter requests | Genesoft ERP" }

/** Full HR: letters employees asked for; issue from a template or decline with a reason */
export default async function LetterRequestsPage() {
    const manager = await canManageHR()
    const res = manager ? await listLetterRequests() : null
    const templates = manager ? await prisma.letterTemplate.findMany({ where: { tenantId: await getTenantId() }, orderBy: { createdAt: "asc" }, select: { id: true, kind: true } }) : []
    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Letter requests</h1>
                <p className="text-sm text-muted-foreground">Letters your people asked for in My Space. Issuing fills in what they need it for.</p>
            </div>
            {!manager ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Letter requests are answered by people with Full HR access. Ask for a letter in My Space.</p>
            ) : !res?.success ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res?.error ?? "The requests couldn't be loaded."}</p>
            ) : (
                <LetterRequestsTable rows={res.data} templateFor={Object.fromEntries(templates.map((t) => [t.kind, t.id]))} /* oldest first, so the newest of each kind wins */ />
            )}
        </div>
    )
}
