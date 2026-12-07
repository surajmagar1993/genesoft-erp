"use client"

import { useMemo, useState, type FormEvent, type KeyboardEvent } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { receiveUnitsBack } from "@/app/actions/rental-invoices"
import type { UnitOnHire } from "@/lib/rental-on-hire"
import { unwrap } from "@/lib/action-result"
import { roundMoney } from "@/lib/gst-engine"
import { cn, errorMessage } from "@/lib/utils"

type Condition = "EXCELLENT" | "GOOD" | "FAIR" | "DAMAGED" | "UNDER_MAINTENANCE"
type Row = { ticked: boolean; condition: Condition; lateFee: string; damageFee: string; notes: string }

const CONDITIONS: { value: Condition; label: string }[] = [
    { value: "EXCELLENT", label: "Excellent" },
    { value: "GOOD", label: "Good" },
    { value: "FAIR", label: "Fair" },
    { value: "DAMAGED", label: "Damaged" },
    { value: "UNDER_MAINTENANCE", label: "Needs maintenance" },
]
const toMaintenance = (c: Condition) => c === "DAMAGED" || c === "UNDER_MAINTENANCE"
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" })
const fee = (v: string) => (Number(v) > 0 ? Number(v) : 0)

/** Tick or scan the units coming back (one customer at a time), set their condition and any fees */
export function ReturnForm({ units, today, currency, locale, presetCustomerId }: {
    units: UnitOnHire[]
    today: string
    currency: string
    locale: string
    presetCustomerId?: string
}) {
    const router = useRouter()
    const customers = useMemo(() => [...new Map(units.map((u) => [u.contactId, u.customer])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [units])
    const [customerId, setCustomerId] = useState(presetCustomerId && customers.some(([id]) => id === presetCustomerId) ? presetCustomerId : customers.length === 1 ? customers[0][0] : "")
    const [returnDate, setReturnDate] = useState(today)
    const [rows, setRows] = useState<Record<string, Row>>(() =>
        Object.fromEntries(units.map((u) => [u.assetId, { ticked: false, condition: "GOOD" as Condition, lateFee: "", damageFee: "", notes: "" }])))
    const [scan, setScan] = useState("")
    const [scanNote, setScanNote] = useState("")
    const [saving, setSaving] = useState(false)
    const { leave, trackProps } = useUnsavedChanges({ customerId, returnDate, rows })

    const mine = units.filter((u) => u.contactId === customerId)
    const ticked = mine.filter((u) => rows[u.assetId]?.ticked)
    const allTicked = mine.length > 0 && ticked.length === mine.length
    const fees = roundMoney(ticked.reduce((sum, u) => sum + fee(rows[u.assetId].lateFee) + fee(rows[u.assetId].damageFee), 0))
    const money = (n: number) => new Intl.NumberFormat(locale, { style: "currency", currency }).format(n)
    const set = (id: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }))

    const pickCustomer = (id: string) => {
        setCustomerId(id)
        setScanNote("")
        // Ticks belong to one customer
        setRows((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...v, ticked: false }])))
    }

    const tickScanned = () => {
        const s = scan.trim().toLowerCase()
        if (!s) return
        const u = units.find((x) => (x.serialNumber ?? "").toLowerCase() === s || x.assetCode.toLowerCase() === s)
        if (!u) setScanNote(`${scan.trim()} isn't out on rent`)
        else if (customerId && u.contactId !== customerId) setScanNote(`${scan.trim()} is with ${u.customer}, not this customer`)
        else {
            if (!customerId) setCustomerId(u.contactId)
            set(u.assetId, { ticked: true })
            setScanNote(`${u.serialNumber ?? u.assetCode} ticked`)
        }
        setScan("")
    }
    const onScanKey = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault()
            tickScanned()
        }
    }

    const conditionForAll = (c: Condition) => setRows((r) => ({ ...r, ...Object.fromEntries(ticked.map((u) => [u.assetId, { ...r[u.assetId], condition: c }])) }))

    const submit = async (e: FormEvent) => {
        e.preventDefault()
        setSaving(true)
        try {
            const done = unwrap(await receiveUnitsBack({
                returnDate,
                units: ticked.map((u) => {
                    const r = rows[u.assetId]
                    return { assetId: u.assetId, condition: r.condition, notes: r.notes, lateFee: r.lateFee || undefined, damageFee: r.damageFee || undefined }
                }),
            }))
            toast.success(`${done.returned} unit${done.returned === 1 ? "" : "s"} received back${done.chargesInvoiceId ? ", charges invoice made" : ""}`)
            router.push(done.chargesInvoiceId ? `/sales/rental/invoices/${done.chargesInvoiceId}` : "/sales/rental/on-rent")
        } catch (err) {
            toast.error(errorMessage(err))
            setSaving(false)
        }
    }

    return (
        <div className="flex-1 space-y-6 p-4 pt-6 sm:p-8" {...trackProps}>
            <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="icon" onClick={() => leave("/sales/rental/on-rent")} aria-label="Back to units on rent"><ArrowLeft className="h-4 w-4" /></Button>
                <div>
                    <h1 className="text-xl font-semibold">Receive units back</h1>
                    <p className="text-sm text-muted-foreground">Units come back into stock. Damaged ones go to maintenance. Rent is billed in advance, so an early return gets no credit: it only stops the next period.</p>
                </div>
            </div>

            {customers.length === 0 ? (
                <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Nothing is out on rent right now.</p>
            ) : (
                <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_18rem] lg:items-start" aria-label="Units coming back">
                    <div className="space-y-6">
                        <section className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2" aria-labelledby="return-who">
                            <h2 id="return-who" className="text-sm font-semibold sm:col-span-2">1. Customer and date</h2>
                            <div className="space-y-1.5">
                                <Label htmlFor="return-customer">Customer</Label>
                                <Select value={customerId} onValueChange={pickCustomer}>
                                    <SelectTrigger id="return-customer"><SelectValue placeholder="Choose a customer" /></SelectTrigger>
                                    <SelectContent>
                                        {customers.map(([id, name]) => <SelectItem key={id} value={id}>{`${name} · ${units.filter((u) => u.contactId === id).length} out`}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="return-date">Return date</Label>
                                <Input id="return-date" type="date" required max={today} value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
                            </div>
                        </section>

                        <section className="space-y-3 rounded-lg border bg-card p-4" aria-labelledby="return-units">
                            <h2 id="return-units" className="text-sm font-semibold">2. Units coming back</h2>
                            <div className="flex flex-wrap items-end gap-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="return-scan">Scan or type a serial number</Label>
                                    <div className="flex gap-2">
                                        <Input id="return-scan" className="w-64" autoComplete="off" value={scan} onChange={(e) => setScan(e.target.value)} onKeyDown={onScanKey} aria-describedby="return-scan-note" />
                                        <Button type="button" variant="outline" onClick={tickScanned}>Tick</Button>
                                    </div>
                                </div>
                                {ticked.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="return-all">Condition of all ticked units</Label>
                                        <Select onValueChange={(v) => conditionForAll(v as Condition)}>
                                            <SelectTrigger id="return-all" className="w-48"><SelectValue placeholder="Set for all" /></SelectTrigger>
                                            <SelectContent>{CONDITIONS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                                        </Select>
                                    </div>
                                )}
                            </div>
                            <p id="return-scan-note" aria-live="polite" className="text-sm text-muted-foreground">{scanNote}</p>

                            {!customerId ? (
                                <p className="text-sm text-muted-foreground">Choose a customer, or scan a serial number, to see their units.</p>
                            ) : (
                                <div className="overflow-x-auto rounded-md border">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead className="w-10">
                                                    <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" aria-label="Tick all units of this customer" checked={allTicked}
                                                        onChange={() => setRows((r) => ({ ...r, ...Object.fromEntries(mine.map((u) => [u.assetId, { ...r[u.assetId], ticked: !allTicked }])) }))} />
                                                </TableHead>
                                                <TableHead>Unit</TableHead>
                                                <TableHead>Paid until</TableHead>
                                                <TableHead>Condition</TableHead>
                                                <TableHead>Late fee</TableHead>
                                                <TableHead>Damage charge</TableHead>
                                                <TableHead>Notes</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {mine.map((u) => {
                                                const r = rows[u.assetId]
                                                const label = u.serialNumber ? `S/N ${u.serialNumber}` : u.assetCode
                                                const late = u.paidUntil < returnDate
                                                return (
                                                    <TableRow key={u.assetId} data-state={r.ticked ? "selected" : undefined}>
                                                        <TableCell>
                                                            <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" aria-label={`Tick ${label}`} checked={r.ticked} onChange={() => set(u.assetId, { ticked: !r.ticked })} />
                                                        </TableCell>
                                                        <TableCell>
                                                            <div className="whitespace-nowrap">{label}</div>
                                                            <div className="text-xs text-muted-foreground">{u.name}</div>
                                                        </TableCell>
                                                        <TableCell className={cn("whitespace-nowrap tabular-nums", late && "text-red-700 dark:text-red-400")}>{day(u.paidUntil)}{late ? " (late)" : ""}</TableCell>
                                                        <TableCell>
                                                            <Select value={r.condition} onValueChange={(v) => set(u.assetId, { condition: v as Condition })} disabled={!r.ticked}>
                                                                <SelectTrigger className="w-44" aria-label={`Condition of ${label}`}><SelectValue /></SelectTrigger>
                                                                <SelectContent>{CONDITIONS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                                                            </Select>
                                                        </TableCell>
                                                        <TableCell>
                                                            <Input className="w-28" type="number" inputMode="decimal" min="0" step="0.01" aria-label={`Late fee for ${label}`} disabled={!r.ticked} value={r.lateFee} onChange={(e) => set(u.assetId, { lateFee: e.target.value })} />
                                                        </TableCell>
                                                        <TableCell>
                                                            <Input className="w-28" type="number" inputMode="decimal" min="0" step="0.01" aria-label={`Damage charge for ${label}`} disabled={!r.ticked} value={r.damageFee} onChange={(e) => set(u.assetId, { damageFee: e.target.value })} />
                                                        </TableCell>
                                                        <TableCell>
                                                            <Input className="w-48" maxLength={500} aria-label={`Notes for ${label}`} disabled={!r.ticked} value={r.notes} onChange={(e) => set(u.assetId, { notes: e.target.value })} />
                                                        </TableCell>
                                                    </TableRow>
                                                )
                                            })}
                                        </TableBody>
                                    </Table>
                                </div>
                            )}
                        </section>
                    </div>

                    <aside className="space-y-3 rounded-lg border bg-card p-4 lg:sticky lg:top-4" aria-labelledby="return-summary">
                        <h2 id="return-summary" className="text-sm font-semibold">Summary</h2>
                        <dl className="space-y-2 text-sm">
                            <div className="flex justify-between"><dt className="text-muted-foreground">Units coming back</dt><dd className="tabular-nums">{ticked.length}</dd></div>
                            <div className="flex justify-between"><dt className="text-muted-foreground">To maintenance</dt><dd className="tabular-nums">{ticked.filter((u) => toMaintenance(rows[u.assetId].condition)).length}</dd></div>
                            <div className="flex justify-between"><dt className="text-muted-foreground">Fees before tax</dt><dd className="font-semibold tabular-nums">{money(fees)}</dd></div>
                        </dl>
                        {fees > 0 && <p className="text-xs text-muted-foreground">The fees go on one charges invoice to this customer, with tax.</p>}
                        <Button type="submit" className="w-full" disabled={saving || !ticked.length}>
                            {saving ? "Receiving…" : `Receive ${ticked.length || ""} unit${ticked.length === 1 ? "" : "s"}`.replace("  ", " ")}
                        </Button>
                        <Button type="button" variant="ghost" className="w-full" onClick={() => leave("/sales/rental/on-rent")}>Cancel</Button>
                    </aside>
                </form>
            )}
        </div>
    )
}
