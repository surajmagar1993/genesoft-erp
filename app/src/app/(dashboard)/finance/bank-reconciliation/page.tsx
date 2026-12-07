import { getBankingPage } from "@/app/actions/finance/bank-reconciliation"
import { BankingClient } from "./banking-client"

export const dynamic = "force-dynamic"
export const metadata = { title: "Bank reconciliation | Genesoft ERP" }

export default async function BankReconciliationPage({ searchParams }: { searchParams: Promise<{ account?: string; statement?: string }> }) {
    const { account, statement } = await searchParams
    const res = await getBankingPage(account, statement)
    return (
        <div className="mx-auto max-w-6xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Bank reconciliation</h1>
                <p className="text-sm text-muted-foreground">Import your bank statement and match each line to what&apos;s in your books: payments, bill payments, expenses and journals. Finish the statement when every line is matched and it adds up.</p>
            </div>
            {!res.success ? <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{res.error}</p> : <BankingClient data={res.data} />}
        </div>
    )
}
