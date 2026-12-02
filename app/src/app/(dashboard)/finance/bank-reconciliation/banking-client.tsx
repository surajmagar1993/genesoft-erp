"use client"

import Link from "next/link"
import { useId, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Plus, Upload } from "lucide-react"
import {
    deleteStatement, excludeLine, expenseFromLine, finishStatement, importStatement, matchLine, reopenStatement, saveBankAccount, transferFromLine, unmatchLine,
    type BankingPage, type LineRow, type MatchInfo,
} from "@/app/actions/finance/bank-reconciliation"
import { csvHeaders, type CsvMapping, type DateOrder } from "@/lib/bank-statement"
import { unwrap } from "@/lib/action-result"
import { formatCurrency } from "@/lib/utils"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

const NONE = "__none__"
const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`))
const entryLabel = (m: MatchInfo) => `${m.entryNumber}${m.reference ? ` · ${m.reference}` : ""}`

/** Label + house Select that shows its chosen text on first paint */
function Pick({ label, value, onChange, options, optional, className = "w-full" }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; optional?: boolean; className?: string }) {
    const id = useId()
    const all = optional ? [{ value: NONE, label: "Not in the file" }, ...options] : options
    const shown = value || (optional ? NONE : "")
    return (
        <div className="grid gap-1">
            <Label htmlFor={id}>{label}</Label>
            <Select value={shown} onValueChange={(v) => onChange(v === NONE ? "" : v)}>
                <SelectTrigger id={id} className={`h-9 ${className}`}><SelectValue placeholder="Choose">{all.find((o) => o.value === shown)?.label}</SelectValue></SelectTrigger>
                <SelectContent>{all.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
        </div>
    )
}

type Modal =
    | { kind: "account"; id: string | null }
    | { kind: "pick" | "expense" | "transfer"; line: LineRow }
    | { kind: "reopen" }
    | null

export function BankingClient({ data }: { data: BankingPage }) {
    const router = useRouter()
    const [busy, start] = useTransition()
    const [modal, setModal] = useState<Modal>(null)
    const money = (n: number) => formatCurrency(n, data.currency)
    const run = (fn: () => Promise<string>, after?: () => void) => start(async () => {
        try { toast.success(await fn()); after?.(); router.refresh() } catch (err) { toast.error(err instanceof Error ? err.message : "That didn't go through") }
    })
    const href = (q: { account?: string; statement?: string }) => `/finance/bank-reconciliation?${new URLSearchParams(q)}`
    const s = data.statement
    const finished = s?.status === "RECONCILED"

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-card p-3">
                {data.account ? (
                    <Pick label="Bank account" className="w-72" value={data.account.id} onChange={(v) => router.push(href({ account: v }))}
                        options={data.accounts.map((a) => ({ value: a.id, label: `${a.accountName} · ${a.bankName} ••${a.accountNumber.slice(-4)}` }))} />
                ) : <p className="text-sm text-muted-foreground">Add your bank account to start.</p>}
                <div className="flex flex-wrap gap-2">
                    {data.account && <Button size="sm" variant="outline" className="h-9" onClick={() => setModal({ kind: "account", id: data.account!.id })}>Edit account</Button>}
                    <Button size="sm" variant="outline" className="h-9" onClick={() => setModal({ kind: "account", id: null })}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add bank account</Button>
                </div>
            </div>

            {data.account && !data.account.ledger && <p className="rounded-lg border bg-muted/40 p-3 text-sm">This bank account isn&apos;t tied to a ledger account yet. Use <strong>Edit account</strong> to choose the one its payments post to.</p>}
            {data.account?.ledger && <ImportCard key={data.account.id} accountId={data.account.id} saved={data.account.csvMapping} busy={busy} run={run} onImported={(id) => router.push(href({ account: data.account!.id, statement: id }))} />}

            {data.statements.length > 0 && (
                <nav aria-label="Statements" className="flex flex-wrap gap-2">
                    {data.statements.map((st) => (
                        <Link key={st.id} href={href({ account: data.account!.id, statement: st.id })} aria-current={st.id === s?.id ? "page" : undefined}
                            className={`rounded-md border px-3 py-1.5 text-sm ${st.id === s?.id ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted"}`}>
                            {day(st.start)} – {day(st.end)} <span className="text-muted-foreground">· {st.status === "RECONCILED" ? "finished" : `${st.open} open`}</span>
                        </Link>
                    ))}
                </nav>
            )}

            {s && (
                <>
                    <Card className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Figure label="Opening balance" value={money(s.opening)} />
                        <Figure label="Lines in this statement" value={money(s.linesTotal)} />
                        <Figure label="Closing balance" value={money(s.closing)} />
                        <Figure label="Difference" value={money(s.difference)} tone={s.difference ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}
                            note={s.difference ? "The lines don't add up to the closing balance: a line may be missing from the file" : "The lines add up"} />
                        <Figure label={`Books on ${day(s.end)}`} value={money(s.ledgerBalance)} note="Balance of the ledger account" />
                        <Figure label="In books, not on a statement yet" value={money(s.uncleared)} note={`${s.unclearedCount} entr${s.unclearedCount === 1 ? "y" : "ies"} up to ${day(s.end)}`} />
                        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:justify-end">
                            <span className={`mr-auto text-sm font-medium lg:mr-0 ${finished ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>{finished ? "Finished" : `${s.open} of ${s.lines} lines open`}</span>
                            {!finished && <Button size="sm" variant="outline" className="h-9" disabled={busy} onClick={async () => {
                                if (!(await confirmAction({ title: "Delete this statement?", description: "Its lines and their matches are removed. Entries in your books stay.", confirmLabel: "Delete statement" }))) return
                                run(async () => { unwrap(await deleteStatement(s.id)); return "Statement deleted" }, () => router.push(href({ account: data.account!.id })))
                            }}>Delete</Button>}
                            {finished
                                ? <Button size="sm" variant="outline" className="h-9" disabled={busy} onClick={() => setModal({ kind: "reopen" })}>Reopen</Button>
                                : <Button size="sm" className="h-9" disabled={busy} onClick={() => run(async () => { unwrap(await finishStatement(s.id)); return "Statement finished" })}>Finish statement</Button>}
                        </div>
                    </Card>

                    <Card>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-28">Date</TableHead>
                                    <TableHead>Bank line</TableHead>
                                    <TableHead className="text-right">Amount</TableHead>
                                    <TableHead>In your books</TableHead>
                                    <TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {data.lines.map((l) => (
                                    <TableRow key={l.id}>
                                        <TableCell className="whitespace-nowrap">{day(l.date)}</TableCell>
                                        <TableCell className="max-w-72"><div className="truncate" title={l.description}>{l.description}</div>{l.reference && <div className="text-xs text-muted-foreground">{l.reference}</div>}</TableCell>
                                        <TableCell className={`whitespace-nowrap text-right tabular-nums ${l.amount > 0 ? "text-emerald-700 dark:text-emerald-400" : ""}`}>{l.amount > 0 ? "+" : "−"}{money(Math.abs(l.amount))}</TableCell>
                                        <TableCell className="max-w-72">
                                            {l.match ? <div className="truncate" title={l.match.narration}><span className="font-medium">{entryLabel(l.match)}</span> <span className="text-muted-foreground">· {l.match.narration}</span></div>
                                                : l.status === "EXCLUDED" ? <span className="text-muted-foreground">Excluded: no entry needed</span>
                                                    : l.suggestions.length ? <span className="text-muted-foreground">Likely {entryLabel(l.suggestions[0])}, {day(l.suggestions[0].date)}</span>
                                                        : <span className="text-amber-700 dark:text-amber-400">Nothing of this amount found</span>}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-right">
                                            {finished ? null : l.status === "UNMATCHED" ? (
                                                <div className="flex justify-end gap-1.5">
                                                    {l.suggestions[0] && <Button size="sm" className="h-8" disabled={busy} onClick={() => run(async () => { unwrap(await matchLine(l.id, l.suggestions[0].journalId)); return `Matched to ${l.suggestions[0].entryNumber}` })}>Match</Button>}
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild><Button size="sm" variant="outline" className="h-8" disabled={busy} aria-label={`More for ${l.description}, ${day(l.date)}`}>More</Button></DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuItem onSelect={() => setModal({ kind: "pick", line: l })}>Choose an entry…</DropdownMenuItem>
                                                            {l.amount < 0 && <DropdownMenuItem onSelect={() => setModal({ kind: "expense", line: l })}>Record as expense…</DropdownMenuItem>}
                                                            <DropdownMenuItem onSelect={() => setModal({ kind: "transfer", line: l })}>Record as transfer…</DropdownMenuItem>
                                                            <DropdownMenuItem onSelect={() => run(async () => { unwrap(await excludeLine(l.id, true)); return "Line excluded" })}>Exclude (no entry needed)</DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </div>
                                            ) : l.status === "EXCLUDED"
                                                ? <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => run(async () => { unwrap(await excludeLine(l.id, false)); return "Line open again" })}>Include</Button>
                                                : <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => run(async () => { unwrap(await unmatchLine(l.id)); return "Unmatched" })}>Unmatch</Button>}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </Card>
                </>
            )}

            <Dialog open={!!modal} onOpenChange={(o) => !o && setModal(null)}>
                {modal?.kind === "account" && <AccountForm key={modal.id ?? "new"} data={data} id={modal.id} busy={busy} close={() => setModal(null)} run={run} onSaved={(id) => router.push(href({ account: id }))} />}
                {modal?.kind === "pick" && <PickEntry data={data} line={modal.line} busy={busy} money={money} run={run} close={() => setModal(null)} />}
                {(modal?.kind === "expense" || modal?.kind === "transfer") && <CreateFromLine kind={modal.kind} data={data} line={modal.line} busy={busy} money={money} run={run} close={() => setModal(null)} />}
                {modal?.kind === "reopen" && s && <Reopen statementId={s.id} busy={busy} run={run} close={() => setModal(null)} />}
            </Dialog>
        </div>
    )
}

function Figure({ label, value, note, tone = "" }: { label: string; value: string; note?: string; tone?: string }) {
    return <div><div className="text-xs text-muted-foreground">{label}</div><div className={`text-lg font-semibold tabular-nums ${tone}`}>{value}</div>{note && <div className="text-xs text-muted-foreground">{note}</div>}</div>
}

type Run = (fn: () => Promise<string>, after?: () => void) => void

function ImportCard({ accountId, saved, busy, run, onImported }: { accountId: string; saved: CsvMapping | null; busy: boolean; run: Run; onImported: (statementId: string) => void }) {
    const fileId = useId()
    const [csv, setCsv] = useState("")
    const [headers, setHeaders] = useState<string[]>([])
    const [m, setM] = useState<CsvMapping>(saved ?? { date: "", description: "", dateOrder: "DMY" })
    const [split, setSplit] = useState(!!saved?.debit)
    const [fileKey, setFileKey] = useState(0) // remount the file input so the same file can be chosen again
    const cols = headers.map((h) => ({ value: h, label: h }))
    const set = (k: keyof CsvMapping) => (v: string) => setM((p) => ({ ...p, [k]: v }))

    const read = async (file: File | undefined) => {
        if (!file) return
        if (file.size > 1_000_000) return void toast.error("The file must be a CSV under 1 MB")
        const text = await file.text()
        const hs = csvHeaders(text)
        if (hs.length < 2) return void toast.error("This doesn't look like a CSV with a header row")
        setCsv(text)
        setHeaders(hs)
        // Keep the saved columns that this file has
        setM((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, k === "dateOrder" || hs.includes(v as string) ? v : ""])) as unknown as CsvMapping)
    }

    return (
        <Card className="p-4">
            <form className="space-y-3" onSubmit={(e) => {
                e.preventDefault()
                const mapping: CsvMapping = { ...m, amount: split ? undefined : m.amount, debit: split ? m.debit : undefined, credit: split ? m.credit : undefined }
                run(async () => {
                    const r = unwrap(await importStatement(accountId, csv, mapping))
                    onImported(r.statementId)
                    return `Imported ${r.added} line${r.added === 1 ? "" : "s"}${r.skipped ? `, ${r.skipped} already imported skipped` : ""}`
                }, () => { setCsv(""); setHeaders([]); setFileKey((k) => k + 1) })
            }}>
                <div className="grid gap-1">
                    <Label htmlFor={fileId}>Import a statement (CSV from your bank)</Label>
                    <div className="flex flex-wrap items-center gap-2">
                        <Input key={fileKey} id={fileId} type="file" accept=".csv,text/csv" className="h-9 w-80" onChange={(e) => read(e.target.files?.[0])} aria-describedby={`${fileId}-help`} />
                        <span id={`${fileId}-help`} className="text-xs text-muted-foreground">Lines already imported are skipped.{saved ? " Columns are remembered from the last import." : ""}</span>
                    </div>
                </div>
                {headers.length > 0 && (
                    <>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <Pick label="Date" value={m.date} onChange={set("date")} options={cols} />
                            <Pick label="Description" value={m.description} onChange={set("description")} options={cols} />
                            <Pick label="Reference (optional)" value={m.reference ?? ""} onChange={set("reference")} options={cols} optional />
                            <Pick label="Running balance (optional)" value={m.balance ?? ""} onChange={set("balance")} options={cols} optional />
                        </div>
                        <fieldset className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                            <legend className="mb-1 text-sm font-medium">Amounts</legend>
                            <label className="flex items-center gap-2"><input type="radio" name="amounts" checked={!split} onChange={() => setSplit(false)} /> One column, money out negative</label>
                            <label className="flex items-center gap-2"><input type="radio" name="amounts" checked={split} onChange={() => setSplit(true)} /> Separate money out and money in columns</label>
                        </fieldset>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {split ? (
                                <>
                                    <Pick label="Money out (withdrawals)" value={m.debit ?? ""} onChange={set("debit")} options={cols} />
                                    <Pick label="Money in (deposits)" value={m.credit ?? ""} onChange={set("credit")} options={cols} />
                                </>
                            ) : <Pick label="Amount" value={m.amount ?? ""} onChange={set("amount")} options={cols} />}
                        </div>
                        <fieldset className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                            <legend className="mb-1 text-sm font-medium">Dates are written</legend>
                            {([["DMY", "Day, month, year"], ["MDY", "Month, day, year"], ["YMD", "Year, month, day"]] as [DateOrder, string][]).map(([v, t]) => (
                                <label key={v} className="flex items-center gap-2"><input type="radio" name="dateOrder" checked={m.dateOrder === v} onChange={() => setM((p) => ({ ...p, dateOrder: v }))} /> {t}</label>
                            ))}
                        </fieldset>
                        <Button type="submit" size="sm" className="h-9" disabled={busy}><Upload className="mr-1.5 h-4 w-4" aria-hidden="true" /> Import statement</Button>
                    </>
                )}
            </form>
        </Card>
    )
}

function AccountForm({ data, id, busy, run, close, onSaved }: { data: BankingPage; id: string | null; busy: boolean; run: Run; close: () => void; onSaved: (id: string) => void }) {
    const a = data.accounts.find((x) => x.id === id)
    const ledgers = data.ledgerAccounts.filter((x) => x.type !== "EXPENSE")
    const [f, setF] = useState({ accountName: a?.accountName ?? "", bankName: a?.bankName ?? "", accountNumber: a?.accountNumber ?? "", ledgerAccountId: a?.ledger?.id ?? ledgers.find((x) => x.code === "1120")?.id ?? "" })
    const field = (k: keyof typeof f, label: string) => (
        <div className="grid gap-1"><Label htmlFor={`ba-${k}`}>{label}</Label><Input id={`ba-${k}`} name={k} required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
    )
    return (
        <DialogContent>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = unwrap(await saveBankAccount(id, f)); onSaved(r.id); return "Bank account saved" }, close) }}>
                <DialogHeader><DialogTitle>{id ? "Edit bank account" : "Add bank account"}</DialogTitle><DialogDescription>Statement lines are matched to entries on the ledger account you choose.</DialogDescription></DialogHeader>
                {field("accountName", "Account name")}
                {field("bankName", "Bank")}
                {field("accountNumber", "Account number")}
                <Pick label="Ledger account" value={f.ledgerAccountId} onChange={(v) => setF({ ...f, ledgerAccountId: v })} options={ledgers.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />
                <DialogFooter><Button type="button" variant="outline" onClick={close}>Cancel</Button><Button type="submit" disabled={busy}>Save</Button></DialogFooter>
            </form>
        </DialogContent>
    )
}

function PickEntry({ data, line, busy, money, run, close }: { data: BankingPage; line: LineRow; busy: boolean; money: (n: number) => string; run: Run; close: () => void }) {
    const [q, setQ] = useState("")
    const rows = useMemo(() => data.candidates.filter((c) => Math.abs(c.amount - line.amount) < 0.005 && `${c.entryNumber} ${c.reference ?? ""} ${c.narration}`.toLowerCase().includes(q.trim().toLowerCase())), [data.candidates, line.amount, q])
    return (
        <DialogContent className="sm:max-w-2xl">
            <DialogHeader><DialogTitle>Choose the entry</DialogTitle><DialogDescription>{day(line.date)} · {line.description} · {money(line.amount)}. Entries of the same amount within 30 days of this statement.</DialogDescription></DialogHeader>
            <div className="grid gap-1"><Label htmlFor="pick-q">Search</Label><Input id="pick-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            {rows.length === 0 ? <p className="text-sm text-muted-foreground">No unmatched entry of this amount. Record it as an expense or a transfer instead, or record the payment first.</p> : (
                <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
                    {rows.map((c) => (
                        <li key={c.journalId} className="flex items-center justify-between gap-3 p-2 text-sm">
                            <span className="min-w-0"><span className="font-medium">{entryLabel(c)}</span> <span className="text-muted-foreground">· {day(c.date)} · {c.narration}</span></span>
                            <Button size="sm" className="h-8" disabled={busy} onClick={() => run(async () => { unwrap(await matchLine(line.id, c.journalId)); return `Matched to ${c.entryNumber}` }, close)}>Match</Button>
                        </li>
                    ))}
                </ul>
            )}
        </DialogContent>
    )
}

function CreateFromLine({ kind, data, line, busy, money, run, close }: { kind: "expense" | "transfer"; data: BankingPage; line: LineRow; busy: boolean; money: (n: number) => string; run: Run; close: () => void }) {
    const options = data.ledgerAccounts.filter((a) => (kind === "expense" ? a.type === "EXPENSE" : a.type !== "EXPENSE" && a.id !== data.account?.ledger?.id)).map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` }))
    const [accountId, setAccountId] = useState("")
    const [title, setTitle] = useState(line.description.slice(0, 120))
    return (
        <DialogContent>
            <form className="space-y-3" onSubmit={(e) => {
                e.preventDefault()
                if (!accountId) return void toast.error(kind === "expense" ? "Choose an expense account" : "Choose the other account")
                run(async () => {
                    if (kind === "transfer") { unwrap(await transferFromLine(line.id, accountId)); return "Transfer recorded and matched" }
                    const r = unwrap(await expenseFromLine(line.id, accountId, title))
                    return r.status === "WAITING" ? "Expense recorded: it waits for approval, match it once approved" : "Expense recorded and matched"
                }, close)
            }}>
                <DialogHeader>
                    <DialogTitle>{kind === "expense" ? "Record as expense" : "Record as transfer"}</DialogTitle>
                    <DialogDescription>{day(line.date)} · {money(line.amount)}. {kind === "expense" ? "A paid expense from this bank account, dated the bank line's day." : `Money ${line.amount < 0 ? "moved from this bank to" : "moved into this bank from"} another bank, cash, card or loan account.`}</DialogDescription>
                </DialogHeader>
                {kind === "expense" && <div className="grid gap-1"><Label htmlFor="cf-title">Title</Label><Input id="cf-title" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></div>}
                <Pick label={kind === "expense" ? "Expense account" : "Other account"} value={accountId} onChange={setAccountId} options={options} />
                <DialogFooter><Button type="button" variant="outline" onClick={close}>Cancel</Button><Button type="submit" disabled={busy}>Record and match</Button></DialogFooter>
            </form>
        </DialogContent>
    )
}

function Reopen({ statementId, busy, run, close }: { statementId: string; busy: boolean; run: Run; close: () => void }) {
    const [reason, setReason] = useState("")
    return (
        <DialogContent>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await reopenStatement(statementId, reason)); return "Statement reopened" }, close) }}>
                <DialogHeader><DialogTitle>Reopen this statement?</DialogTitle><DialogDescription>Its matches can be changed again. The reason goes in the activity log.</DialogDescription></DialogHeader>
                <div className="grid gap-1"><Label htmlFor="ro-reason">Reason</Label><Input id="ro-reason" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
                <DialogFooter><Button type="button" variant="outline" onClick={close}>Cancel</Button><Button type="submit" disabled={busy}>Reopen</Button></DialogFooter>
            </form>
        </DialogContent>
    )
}
