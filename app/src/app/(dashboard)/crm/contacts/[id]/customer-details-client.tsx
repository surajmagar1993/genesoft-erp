"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import Papa from "papaparse"
import { ArrowLeft, ChevronDown, Download, FileText, Link2, Pencil, Receipt, ShoppingCart, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteContact, type Contact } from "@/app/actions/crm/contacts"
import { RequireRole } from "@/components/auth/role-context"
import { confirmAction } from "@/components/confirm-dialog"
import { createStatementLink, type CustomerLedgerData, type CustomerTransactionRow, type CustomerTransactions, type LedgerEntry } from "@/app/actions/crm/ledger"
import { unwrap } from "@/lib/action-result"
import type { Task } from "@/app/actions/crm/tasks"
import type { CommunicationLog } from "@/app/actions/crm/communications"
import type { PortalStatus } from "@/app/actions/crm/portal-actions"
import type { AddressJson } from "@/lib/json-types"
import EntityTasks from "@/components/crm/EntityTasks"
import EntityCommunications from "@/components/crm/EntityCommunications"
import { CustomerPortalCard } from "@/components/crm/customer-portal-card"
import { StatusPill } from "@/components/documents/status-pill"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn, formatCurrency } from "@/lib/utils"
import { statementRange } from "@/lib/statement-range"
import { formatDocDate, parseDocDate } from "../../../sales/invoices/invoice-status"

interface Props {
    contact: Contact
    ledger: CustomerLedgerData
    transactions: CustomerTransactions
    initialTasks: Task[]
    initialLogs: CommunicationLog[]
    portal: PortalStatus | null
    listQuery: string
}

/** Address JSON as lines (whatever form it was entered in), without empty parts */
function addressLines(a: AddressJson | undefined): string[] {
    if (!a) return []
    const pin = String(a.pincode || a.zip || a.postalCode || "")
    return [
        a.line1, a.line2, a.street,
        [a.city, a.state].filter(Boolean).join(", ") + (pin ? ` ${pin}` : ""),
        a.country,
    ].map((s) => String(s ?? "").trim()).filter(Boolean)
}

const ENTRY_LABEL: Record<string, string> = { INVOICE: "Invoice", PAYMENT: "Payment", CREDIT_NOTE: "Credit note", REFUND: "Refund", OPENING_BALANCE: "Opening balance" }

/** One customer: what they owe, their documents, their statement and your notes */
export default function CustomerDetailsClient({ contact, ledger, transactions, initialTasks, initialLogs, portal, listQuery }: Props) {
    const router = useRouter()
    const { summary } = ledger
    const currency = summary.currency || contact.currency_code
    const money = (n: number) => formatCurrency(n, currency)
    const back = `/crm/contacts${listQuery ? `?${listQuery}` : ""}`
    const isCompany = contact.type === "COMPANY"
    const [pending, start] = useTransition()

    // Ask first, outside the transition: a dialog opened inside one would wait for it to finish
    const remove = async () => {
        if (!(await confirmAction({ title: "Delete customer", description: `${contact.display_name} is deleted for good. A customer with invoices or other documents can't be deleted; mark them inactive instead.`, confirmLabel: "Delete", destructive: true }))) return
        start(async () => {
            const { error } = await deleteContact(contact.id)
            if (error) toast.error(error)
            else {
                toast.success("Customer deleted")
                router.push(back)
            }
        })
    }

    return (
        <div className="space-y-4 pb-12">
            <div className="space-y-3 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                        <Button asChild variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Back to customers">
                            <Link href={back}><ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link>
                        </Button>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-xl font-semibold tracking-tight">{contact.display_name}</h2>
                                <StatusPill label={isCompany ? "Business" : "Individual"} tone="muted" />
                                {contact.is_active ? null : <StatusPill label="Inactive" tone="warning" />}
                            </div>
                            <p className="mt-0.5 truncate text-sm text-muted-foreground">
                                {[contact.email, contact.phone].filter(Boolean).join(" · ") || "No email or phone saved"}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => router.push(`/crm/contacts/${contact.id}/edit`)}>
                            <Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" /> Edit
                        </Button>
                        <RequireRole min="MANAGER">
                            <Button size="sm" variant="outline" disabled={pending} onClick={remove} className="text-destructive hover:bg-destructive/10">
                                <Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Delete
                            </Button>
                        </RequireRole>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button size="sm">New transaction <ChevronDown className="ml-1.5 h-4 w-4" aria-hidden="true" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild><Link href={`/sales/invoices/new?customerId=${contact.id}`}><FileText className="mr-2 h-4 w-4" aria-hidden="true" /> Invoice</Link></DropdownMenuItem>
                                <DropdownMenuItem asChild><Link href={`/sales/quotes/new?customerId=${contact.id}`}><Receipt className="mr-2 h-4 w-4" aria-hidden="true" /> Quote</Link></DropdownMenuItem>
                                <DropdownMenuItem asChild><Link href={`/sales/orders/new?customerId=${contact.id}`}><ShoppingCart className="mr-2 h-4 w-4" aria-hidden="true" /> Sales order</Link></DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm sm:grid-cols-4">
                    <div>
                        <dt className="text-xs text-muted-foreground">Receivables</dt>
                        <dd className={cn("text-base font-semibold tabular-nums", summary.outstandingBalance > 0 && "text-warning")}>{ledger.restricted ? "—" : money(summary.outstandingBalance)}</dd>
                    </div>
                    <div>
                        <dt className="text-xs text-muted-foreground">Overdue</dt>
                        <dd className={cn("text-base font-semibold tabular-nums", (summary.overdueAmount ?? 0) > 0 && "text-danger")}>{ledger.restricted || summary.overdueAmount === null ? "—" : money(summary.overdueAmount)}</dd>
                    </div>
                    <div>
                        <dt className="text-xs text-muted-foreground">Unused credits</dt>
                        <dd className="text-base font-semibold tabular-nums">{transactions.unusedCredits === null ? "—" : money(transactions.unusedCredits)}</dd>
                    </div>
                    <div>
                        <dt className="text-xs text-muted-foreground">Total invoiced</dt>
                        <dd className="text-base font-semibold tabular-nums">{ledger.restricted ? "—" : money(summary.totalInvoiced)}</dd>
                    </div>
                </dl>
            </div>

            <Tabs defaultValue="overview">
                <TabsList variant="line" aria-label="Customer sections">
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="transactions">Transactions</TabsTrigger>
                    <TabsTrigger value="statement">Statement</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="mt-4">
                    <Overview contact={contact} ledger={ledger.entries} currency={currency} portal={portal} />
                </TabsContent>
                <TabsContent value="transactions" className="mt-4 space-y-4">
                    {/* Each kind shows only with access to its module (null from the server) */}
                    {transactions.invoices ? <TransactionSection title="Invoices" rows={transactions.invoices} dueLabel="Due" newHref={`/sales/invoices/new?customerId=${contact.id}`} /> : null}
                    {transactions.payments ? <TransactionSection title="Payments received" rows={transactions.payments} statusLabel="Method" /> : null}
                    {transactions.quotes ? <TransactionSection title="Quotes" rows={transactions.quotes} dueLabel="Valid until" newHref={`/sales/quotes/new?customerId=${contact.id}`} /> : null}
                    {transactions.orders ? <TransactionSection title="Sales orders" rows={transactions.orders} dueLabel="Expected" newHref={`/sales/orders/new?customerId=${contact.id}`} /> : null}
                    {transactions.creditNotes ? <TransactionSection title="Credit notes" rows={transactions.creditNotes} openLabel="Unused" /> : null}
                    {Object.values(transactions).every((v) => v === null) ? <p className="text-sm text-muted-foreground">Your access doesn&apos;t include this customer&apos;s sales documents.</p> : null}
                </TabsContent>
                <TabsContent value="statement" className="mt-4">
                    {/* Amounts are in the business's currency (the ledger converts foreign documents) */}
                    {ledger.restricted
                        ? <p className="text-sm text-muted-foreground">Your access doesn&apos;t include this customer&apos;s statement.</p>
                        : <Statement contactId={contact.id} entries={ledger.entries} currency={currency} customerName={contact.display_name} />}
                </TabsContent>
                <TabsContent value="activity" className="mt-4 grid gap-4 xl:grid-cols-2">
                    {/* Both bring their own heading and add button */}
                    <EntityCommunications entityId={contact.id} entityType="contact" initialLogs={initialLogs} />
                    <EntityTasks entityId={contact.id} entityType="contact" initialTasks={initialTasks} />
                </TabsContent>
            </Tabs>
        </div>
    )
}

/* ── Overview ── */
function Overview({ contact, ledger, currency, portal }: { contact: Contact; ledger: LedgerEntry[]; currency: string; portal: PortalStatus | null }) {
    const taxIds: [string, string | null | undefined][] = [
        ["GSTIN", contact.gstin], ["PAN", contact.pan], ["VAT number", contact.vat_number_ksa], ["CR number", contact.cr_number],
        ["TRN", contact.trn], ["EIN", contact.ein], ["Tax number", contact.tax_number], ["MSME / Udyam", contact.msme_udyam],
    ]
    const details: [string, React.ReactNode][] = [
        ["Email", contact.email],
        ["Phone", contact.phone],
        ["Mobile", contact.mobile],
        ["Website", contact.website],
        ...taxIds.filter(([, v]) => v).map(([k, v]) => [k, <span key={k} className="font-mono">{v}</span>] as [string, React.ReactNode]),
        ["Customer group", contact.customer_group ? <span className="capitalize">{contact.customer_group}</span> : null],
        ["Currency", contact.currency_code],
        ["Credit limit", contact.credit_limit ? formatCurrency(Number(contact.credit_limit), currency) : null],
        ["Customer since", formatDocDate(contact.created_at)],
    ]
    const billing = addressLines(contact.billing_address)
    const shipping = addressLines(contact.shipping_address)
    return (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-4">
                <section aria-labelledby="details-h" className="rounded-lg border bg-card p-4">
                    <h3 id="details-h" className="mb-3 text-base font-semibold">Details</h3>
                    <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
                        {details.map(([k, v]) => (
                            <div key={k} className="contents">
                                <dt className="text-muted-foreground">{k}</dt>
                                <dd className="min-w-0 break-words">{v || <span className="text-muted-foreground">—</span>}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
                <section aria-labelledby="addr-h" className="rounded-lg border bg-card p-4">
                    <h3 id="addr-h" className="mb-3 text-base font-semibold">Addresses</h3>
                    <div className="grid gap-4 sm:grid-cols-2 text-sm">
                        <div>
                            <p className="mb-1 text-xs font-semibold text-muted-foreground">Billing address</p>
                            {billing.length ? <address className="not-italic">{billing.map((l, i) => <span key={i} className="block">{l}</span>)}</address> : <p className="text-muted-foreground">Not saved</p>}
                        </div>
                        <div>
                            <p className="mb-1 text-xs font-semibold text-muted-foreground">Shipping address</p>
                            {shipping.length ? <address className="not-italic">{shipping.map((l, i) => <span key={i} className="block">{l}</span>)}</address> : <p className="text-muted-foreground">Same as billing</p>}
                        </div>
                    </div>
                </section>
            </div>
            <div className="space-y-4">
                {ledger.length ? <IncomeChart entries={ledger} currency={currency} /> : null}
                <CustomerPortalCard contactId={contact.id} initial={portal} />
            </div>
        </div>
    )
}

/**
 * What was invoiced to the customer in each of the last 6 months. A figure with a caption and a data table
 * for screen readers (modern-web-guidance: accessibility, "complex images and charts").
 */
function IncomeChart({ entries, currency }: { entries: LedgerEntry[]; currency: string }) {
    const months = useMemo(() => {
        const now = new Date()
        const list = Array.from({ length: 6 }, (_, i) => {
            const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1))
            return { key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`, label: d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }), year: d.getUTCFullYear(), total: 0 }
        })
        for (const e of entries) {
            if (e.type !== "INVOICE") continue
            const d = parseDocDate(e.date)
            const m = list.find((x) => x.key === `${d.getUTCFullYear()}-${d.getUTCMonth()}`)
            if (m) m.total += e.debit
        }
        return list
    }, [entries])
    const max = Math.max(...months.map((m) => m.total), 0)
    const sum = months.reduce((s, m) => s + m.total, 0)
    return (
        <figure aria-labelledby="income-h" className="rounded-lg border bg-card p-4">
            <h3 id="income-h" className="text-base font-semibold">Invoiced, last 6 months</h3>
            <figcaption className="mb-3 text-sm text-muted-foreground">{formatCurrency(sum, currency)} in total</figcaption>
            <div aria-hidden="true" className="flex h-32 items-end gap-2">
                {months.map((m) => (
                    <div key={m.key} className="flex flex-1 flex-col items-center gap-1">
                        <div className="w-full rounded-t-sm border border-primary/40 bg-primary/70" style={{ height: max ? `${Math.max(2, (m.total / max) * 100)}%` : "2%" }} />
                        <span className="text-xs text-muted-foreground">{m.label}</span>
                    </div>
                ))}
            </div>
            <table className="sr-only">
                <caption>Amount invoiced per month</caption>
                <thead><tr><th scope="col">Month</th><th scope="col">Invoiced</th></tr></thead>
                <tbody>{months.map((m) => <tr key={m.key}><th scope="row">{m.label} {m.year}</th><td>{formatCurrency(m.total, currency)}</td></tr>)}</tbody>
            </table>
        </figure>
    )
}

/* ── Transactions ── */
function TransactionSection({ title, rows, dueLabel, statusLabel = "Status", openLabel, newHref }: {
    title: string
    rows: CustomerTransactionRow[]
    dueLabel?: string
    statusLabel?: string
    openLabel?: string
    newHref?: string
}) {
    const id = `tx-${title.toLowerCase().replace(/\s+/g, "-")}`
    return (
        <section aria-labelledby={id} className="rounded-lg border bg-card">
            <div className="flex items-center justify-between gap-2 px-4 py-3">
                <h3 id={id} className="text-base font-semibold">{title} <span className="text-sm font-normal text-muted-foreground">({rows.length})</span></h3>
                {newHref ? <Button asChild size="sm" variant="outline"><Link href={newHref}>New</Link></Button> : null}
            </div>
            {rows.length === 0 ? (
                <p className="border-t px-4 py-4 text-sm text-muted-foreground">None yet.</p>
            ) : (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Number</TableHead>
                            <TableHead>Date</TableHead>
                            {dueLabel ? <TableHead>{dueLabel}</TableHead> : null}
                            <TableHead>{statusLabel}</TableHead>
                            <TableHead className="text-right">Amount</TableHead>
                            {openLabel ? <TableHead className="text-right">{openLabel}</TableHead> : null}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((r, i) => (
                            <TableRow key={`${r.id}-${i}`}>
                                <TableCell>
                                    {r.href ? <Link href={r.href} className="font-medium text-primary underline-offset-4 hover:underline">{r.number}</Link> : <span className="font-medium">{r.number}</span>}
                                    {r.detail ? <span className="block text-xs text-muted-foreground">{r.detail}</span> : null}
                                </TableCell>
                                <TableCell>{formatDocDate(r.date)}</TableCell>
                                {dueLabel ? <TableCell>{formatDocDate(r.due)}</TableCell> : null}
                                <TableCell className="capitalize">{r.status.toLowerCase().replace(/_/g, " ")}</TableCell>
                                <TableCell className="text-right tabular-nums">{formatCurrency(r.total, r.currency)}</TableCell>
                                {openLabel ? <TableCell className="text-right tabular-nums">{formatCurrency(r.open ?? 0, r.currency)}</TableCell> : null}
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
        </section>
    )
}

/* ── Statement ── */
function Statement({ contactId, entries: newestFirst, currency, customerName }: { contactId: string; entries: LedgerEntry[]; currency: string; customerName: string }) {
    // The ledger comes newest first; a statement reads oldest first with a running balance
    const entries = useMemo(() => [...newestFirst].reverse(), [newestFirst])
    const [from, setFrom] = useState("")
    const [to, setTo] = useState("")
    const day = (iso: string) => iso.slice(0, 10)
    const { opening, shown, closing, totals } = statementRange(entries, from, to)

    const [sharing, startShare] = useTransition()
    const range = new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString()
    const share = () => startShare(async () => {
        try {
            const { path, expiresAt } = unwrap(await createStatementLink(contactId, from, to))
            const url = `${window.location.origin}${path}`
            await navigator.clipboard.writeText(url).catch(() => { throw new Error(`Copy this link: ${url}`) })
            toast.success(`Link copied. It works until ${formatDocDate(expiresAt)}; anyone with it can download this statement.`)
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "The link couldn't be made")
        }
    })

    const download = () => {
        const rows = [
            ...(from ? [{ Date: from, Type: "Opening balance", Reference: "", Description: "", Debit: "", Credit: "", Balance: opening }] : []),
            ...shown.map((e) => ({ Date: day(e.date), Type: ENTRY_LABEL[e.type] ?? e.type, Reference: e.reference, Description: e.description, Debit: e.debit || "", Credit: e.credit || "", Balance: e.balance })),
        ]
        const csv = Papa.unparse(rows, { escapeFormulae: true })
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
        const a = document.createElement("a")
        a.href = url
        a.download = `statement-${customerName.replace(/[^\w-]+/g, "_")}${from ? `-${from}` : ""}${to ? `-to-${to}` : ""}.csv`
        a.click()
        URL.revokeObjectURL(url)
    }

    return (
        <section aria-labelledby="statement-h" className="rounded-lg border bg-card">
            <div className="flex flex-wrap items-end justify-between gap-3 px-4 py-3">
                <h3 id="statement-h" className="text-base font-semibold">Statement of account</h3>
                <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-1">
                        <Label htmlFor="st-from" className="text-xs">From</Label>
                        <Input id="st-from" type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="st-to" className="text-xs">To</Label>
                        <Input id="st-to" type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
                    </div>
                    <Button variant="outline" onClick={download} disabled={!shown.length && !from}>
                        <Download className="mr-1.5 h-4 w-4" aria-hidden="true" /> CSV
                    </Button>
                    <Button asChild variant="outline">
                        <a href={`/api/customers/${contactId}/statement${range ? `?${range}` : ""}`} download><Download className="mr-1.5 h-4 w-4" aria-hidden="true" /> PDF</a>
                    </Button>
                    <Button variant="outline" onClick={share} disabled={sharing}>
                        <Link2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Copy share link
                    </Button>
                </div>
            </div>
            {entries.length === 0 ? (
                <p className="border-t px-4 py-4 text-sm text-muted-foreground">No invoices or payments yet.</p>
            ) : (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead>Reference</TableHead>
                            <TableHead className="text-right">Debit</TableHead>
                            <TableHead className="text-right">Credit</TableHead>
                            <TableHead className="text-right">Balance</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {from ? (
                            <TableRow className="bg-muted/30">
                                <TableCell>{formatDocDate(from)}</TableCell>
                                <TableCell colSpan={4} className="font-medium">Opening balance</TableCell>
                                <TableCell className="text-right font-semibold tabular-nums">{formatCurrency(opening, currency)}</TableCell>
                            </TableRow>
                        ) : null}
                        {shown.map((e) => (
                            <TableRow key={`${e.type}-${e.id}`}>
                                <TableCell className="text-muted-foreground">{formatDocDate(e.date)}</TableCell>
                                <TableCell>{ENTRY_LABEL[e.type] ?? e.type}</TableCell>
                                <TableCell>
                                    <span className="font-medium">{e.reference}</span>
                                    {e.description ? <span className="block max-w-[16rem] truncate text-xs text-muted-foreground">{e.description}</span> : null}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">{e.debit > 0 ? formatCurrency(e.debit, currency) : "—"}</TableCell>
                                <TableCell className="text-right tabular-nums">{e.credit > 0 ? formatCurrency(e.credit, currency) : "—"}</TableCell>
                                <TableCell className={cn("text-right font-semibold tabular-nums", e.balance > 0 && "text-warning")}>{formatCurrency(e.balance, currency)}</TableCell>
                            </TableRow>
                        ))}
                        <TableRow className="border-t-2 bg-muted/40 font-semibold">
                            <TableCell colSpan={3} className="text-right">Closing balance</TableCell>
                            <TableCell className="text-right tabular-nums">{formatCurrency(totals.debit, currency)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatCurrency(totals.credit, currency)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatCurrency(closing, currency)}</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            )}
        </section>
    )
}
