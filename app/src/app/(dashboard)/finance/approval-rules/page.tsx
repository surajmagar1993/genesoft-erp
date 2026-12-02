import { listApprovalRules } from "@/app/actions/approvals"
import { RulesEditor } from "./rules-editor"

export const dynamic = "force-dynamic"
export const metadata = { title: "Approval rules | Genesoft ERP" }

/** Admins: which expenses, bills, purchase orders and timesheets need approving, and by whom */
export default async function ApprovalRulesPage() {
    const res = await listApprovalRules()
    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Approval rules</h1>
                <p className="text-sm text-muted-foreground">A document needs approving when it reaches a rule&apos;s amount; the rule with the highest amount it reaches applies. No rule, no approval. Nobody approves their own document (an admin who is the only approver can, with a note), and changing a document&apos;s amount or supplier starts its approval again.</p>
            </div>
            {!res.success ? <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res.error}</p> : <RulesEditor {...res.data} />}
        </div>
    )
}
