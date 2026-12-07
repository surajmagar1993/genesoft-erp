import { Download } from "lucide-react"
import { getTallyExportView } from "@/app/actions/finance/tally-export"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn, formatCurrency } from "@/lib/utils"

export const dynamic = "force-dynamic"
export const metadata = { title: "Export to Tally | Genesoft ERP" }

const day = (v: string | string[] | undefined) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)

/** Finance → Export to Tally: the ledger of a period as TallyPrime masters and transactions (PHASE7_PLAN.md) */
export default async function TallyExportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const sp = await searchParams
    const res = await getTallyExportView(day(sp.from), day(sp.to))
    const from = res.success ? res.data.from : day(sp.from) ?? ""
    const to = res.success ? res.data.to : day(sp.to) ?? ""
    const s = res.success ? res.data.summary : null
    const link = (part: string) => `/api/finance/tally-export?part=${part}&from=${from}&to=${to}`
    const vouchers = s?.vouchers.reduce((n, v) => n + v.count, 0) ?? 0

    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div>
                <h1 className="text-xl font-semibold">Export to Tally</h1>
                <p className="text-sm text-muted-foreground">Your books for a period as two files TallyPrime imports: the ledgers with their opening balances, then the vouchers. Customers and suppliers come with their open invoices and bills, so outstandings in Tally match Genesoft.</p>
            </div>

            <search className="rounded-lg border bg-card p-4">
                <form method="GET" className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1.5">
                        <Label htmlFor="tally-from">From</Label>
                        <Input id="tally-from" name="from" type="date" required defaultValue={from} className="w-44" />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="tally-to">To</Label>
                        <Input id="tally-to" name="to" type="date" required defaultValue={to} className="w-44" />
                    </div>
                    <button type="submit" className={buttonVariants({ variant: "outline" })}>Show period</button>
                </form>
            </search>

            {!res.success ? (
                <p role="alert" className="rounded-lg border bg-muted/40 p-3 text-sm">{res.error}</p>
            ) : (
                <section aria-labelledby="tally-what" className="space-y-3 rounded-lg border bg-card p-4">
                    <h2 id="tally-what" className="text-sm font-semibold">What will be exported</h2>
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                        <div><dt className="text-muted-foreground">Ledgers</dt><dd className="tabular-nums">{s!.ledgers} ({s!.parties} customers and suppliers)</dd></div>
                        <div><dt className="text-muted-foreground">Vouchers</dt><dd className="tabular-nums">{vouchers}</dd></div>
                        <div><dt className="text-muted-foreground">Debits = credits</dt><dd className="tabular-nums">{formatCurrency(s!.totalDebit, s!.currency)} = {formatCurrency(s!.totalCredit, s!.currency)}</dd></div>
                    </dl>
                    {s!.vouchers.length > 0 && (
                        <p className="text-sm text-muted-foreground">{s!.vouchers.map((v) => `${v.type} ${v.count}`).join(" · ")}</p>
                    )}
                    {(s!.openingDifference !== 0 || s!.totalDebit !== s!.totalCredit) && (
                        <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">The ledger doesn&apos;t balance for this period. Run Finance → General ledger → Rebuild ledger before exporting.</p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                        <a href={link("masters")} download className={buttonVariants()}><Download aria-hidden="true" />1. Ledgers (masters)</a>
                        <a href={link("vouchers")} download className={cn(buttonVariants({ variant: "outline" }))}><Download aria-hidden="true" />2. Vouchers (transactions)</a>
                    </div>
                </section>
            )}

            <section aria-labelledby="tally-how" className="space-y-2 rounded-lg border bg-card p-4 text-sm">
                <h2 id="tally-how" className="font-semibold">Importing in TallyPrime</h2>
                <ol className="list-decimal space-y-1 pl-5">
                    <li>Open the company in TallyPrime. Its base currency must be the same as this business&apos;s, and Debit/Credit Notes must be switched on (F11 Features → Accounting).</li>
                    <li>Gateway of Tally → Import → Masters: choose the ledgers file. Opening balances are as on the first day of the period, so they are right only for the first period you import: for later periods choose &quot;Ignore duplicates&quot;, so ledgers already in Tally keep theirs and only new customers, suppliers and accounts are added.</li>
                    <li>Gateway of Tally → Import → Transactions: choose the vouchers file.</li>
                    <li>Check the trial balance in Tally against Finance → General ledger → Trial balance for the same date.</li>
                </ol>
                <p className="text-muted-foreground">Export periods one after another, without gaps, and import each period once. If you change a document here after exporting, delete that period&apos;s vouchers in Tally before importing it again. A credit note used on a different invoice from the one it was raised against stays as its own bill in Tally; the totals are still right.</p>
            </section>
        </div>
    )
}
