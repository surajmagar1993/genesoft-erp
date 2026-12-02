import { myApprovals } from "@/app/actions/approvals"
import { ApprovalsList } from "./approvals-list"

export const dynamic = "force-dynamic"
export const metadata = { title: "Approvals | Genesoft ERP" }

/** Documents waiting at a level the signed-in member may approve (any module: the rule names who approves) */
export default async function ApprovalsPage() {
    const res = await myApprovals()
    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Waiting for my approval</h1>
                <p className="text-sm text-muted-foreground">Expenses, bills, purchase orders and timesheets your business&apos;s approval rules send to you. Once the last level approves, the document moves on by itself.</p>
            </div>
            {!res.success ? <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res.error}</p> : <ApprovalsList rows={res.data} />}
        </div>
    )
}
