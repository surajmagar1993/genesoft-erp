"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { PackageMinus, PackagePlus, Search } from "lucide-react"
import type { ActionResult } from "@/lib/action-result"
import { unwrap } from "@/lib/action-result"
import { parseSerialList } from "@/lib/serial-list"
import {
    addItemSerials, deleteItemSerial, keepStockOf, restoreSerials, setSerialsMaintenance, startSerialTracking, stopSerialTracking, transferSerials, writeOffSerials,
    type ItemSerials,
} from "@/app/actions/serials"
import { adjustStock } from "@/app/actions/inventory"
import { StatusPill } from "@/components/documents/status-pill"
import type { StatusTone } from "@/components/documents/document-list-pane"
import { RequireRole } from "@/components/auth/role-context"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { ChoiceGroup } from "@/components/ui/choice-group"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"

const TONE: Record<string, StatusTone> = { AVAILABLE: "success", RETURNED: "success", MAINTENANCE: "warning", ALLOCATED: "info", SOLD: "muted", DEFECTIVE: "danger" }
const WRITE_OFF_REASONS = ["Damaged", "Lost", "Used in the business", "Stock count correction"] as const

/**
 * Stock of one item on its page (SERIAL_ITEMS_PLAN.md Steps 1–2): goods with serial numbers list their
 * units and change stock by serial; other goods adjust by quantity in a warehouse.
 */
/** A service: not kept in stock until it is turned into goods (Step 3) */
export function ServiceStock({ productId, name }: { productId: string; name: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    return (
        <section aria-labelledby="item-stock-actions" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
            <div>
                <h3 id="item-stock-actions" className="text-base font-semibold">Stock</h3>
                <p className="text-sm text-muted-foreground">A service isn&apos;t kept in stock. To count it, make it goods: its stock starts at 0 and you can adjust it after.</p>
            </div>
            <RequireRole min="USER">
                <Button size="sm" variant="outline" disabled={pending} onClick={async () => {
                    if (!(await confirmAction({ title: "Keep stock of this item", description: `${name} becomes goods with 0 in stock. Invoices will take it out of stock from now on.`, confirmLabel: "Keep stock" }))) return
                    start(async () => {
                        try { unwrap(await keepStockOf(productId)); toast.success("Now kept in stock"); router.refresh() } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong") }
                    })
                }}>Keep stock of this item</Button>
            </RequireRole>
        </section>
    )
}

export function ItemStock({ productId, name, unit, data }: { productId: string; name: string; unit: string; data: ItemSerials }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const run = <T,>(fn: () => Promise<ActionResult<T>>, done: string, after?: () => void) =>
        start(async () => {
            try {
                unwrap(await fn())
                toast.success(done)
                after?.()
                router.refresh()
            } catch (e) {
                toast.error(e instanceof Error ? e.message : "Something went wrong")
            }
        })

    if (!data.tracksSerials) return <QuantityStock productId={productId} name={name} unit={unit} data={data} pending={pending} run={run} />
    return <SerialStock productId={productId} name={name} data={data} pending={pending} run={run} />
}

type Run = <T>(fn: () => Promise<ActionResult<T>>, done: string, after?: () => void) => void

/* ── Goods counted by quantity ── */

function QuantityStock({ productId, name, unit, data, pending, run }: { productId: string; name: string; unit: string; data: ItemSerials; pending: boolean; run: Run }) {
    const [adjusting, setAdjusting] = useState(false)
    const [tracking, setTracking] = useState(false)
    return (
        <section aria-labelledby="item-stock-actions" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
            <div>
                <h3 id="item-stock-actions" className="text-base font-semibold">Stock</h3>
                <p className="text-sm text-muted-foreground">Counted by quantity. Switch on serial numbers to record each unit (for example laptops of one model).</p>
            </div>
            <RequireRole min="USER">
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setTracking(true)} disabled={pending}>Track serial numbers</Button>
                    <Button size="sm" onClick={() => setAdjusting(true)} disabled={pending || data.warehouses.length === 0} title={data.warehouses.length === 0 ? "Add a warehouse in Inventory first" : undefined}>Adjust stock</Button>
                </div>
            </RequireRole>
            {adjusting && <AdjustQuantity productId={productId} name={name} unit={unit} data={data} pending={pending} run={run} onClose={() => setAdjusting(false)} />}
            {tracking && <StartTracking productId={productId} name={name} data={data} pending={pending} run={run} onClose={() => setTracking(false)} />}
        </section>
    )
}

function AdjustQuantity({ productId, name, unit, data, pending, run, onClose }: { productId: string; name: string; unit: string; data: ItemSerials; pending: boolean; run: Run; onClose: () => void }) {
    const [kind, setKind] = useState<"IN" | "OUT" | "ADJUSTMENT">("IN")
    const [warehouseId, setWarehouseId] = useState(data.warehouses[0]?.id ?? "")
    const [qty, setQty] = useState("")
    const [reason, setReason] = useState("")
    const inWarehouse = data.stock.warehouses.find((w) => w.id === warehouseId)?.quantity ?? 0
    const n = Number(qty)
    const valid = warehouseId && Number.isFinite(n) && (kind === "ADJUSTMENT" ? n >= 0 : n > 0)
    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Adjust stock</DialogTitle>
                    <DialogDescription>{name}: {inWarehouse} {unit} in this warehouse now.</DialogDescription>
                </DialogHeader>
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault()
                        if (!valid) return
                        // Set count sends the counted quantity; the server works out the difference
                        run(() => adjustStock({ productId, warehouseId, type: kind, quantity: n, reason: reason.trim() || undefined }), "Stock updated", onClose)
                    }}
                >
                    <ChoiceGroup label="Change" value={kind} onChange={setKind} options={[{ value: "IN", label: "Add" }, { value: "OUT", label: "Remove" }, { value: "ADJUSTMENT", label: "Set counted quantity" }]} />
                    <div className="space-y-2">
                        <Label htmlFor="adj-warehouse">Warehouse</Label>
                        <Select value={warehouseId} onValueChange={setWarehouseId}>
                            <SelectTrigger id="adj-warehouse" className="w-full"><SelectValue placeholder="Choose a warehouse" /></SelectTrigger>
                            <SelectContent>{data.warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="adj-qty">{kind === "ADJUSTMENT" ? "Counted quantity" : "Quantity"}</Label>
                        <Input id="adj-qty" type="number" inputMode="decimal" min={0} step="any" value={qty} onChange={(e) => setQty(e.target.value)} required />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="adj-reason">Reason</Label>
                        <Input id="adj-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Enter the reason for this change" />
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                        <Button type="submit" disabled={pending || !valid}>Save</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

/** Switching tracking on: a serial for every unit in stock, per warehouse */
function StartTracking({ productId, name, data, pending, run, onClose }: { productId: string; name: string; data: ItemSerials; pending: boolean; run: Run; onClose: () => void }) {
    const placed = data.stock.warehouses.filter((w) => w.quantity > 0)
    const unplaced = Math.max(0, data.stock.total - placed.reduce((n, w) => n + w.quantity, 0))
    const [lists, setLists] = useState<Record<string, string>>(() => (placed[0] && data.legacySerial ? { [placed[0].id]: data.legacySerial } : {}))
    const [extraWarehouse, setExtraWarehouse] = useState(data.warehouses.find((w) => !placed.some((p) => p.id === w.id))?.id ?? data.warehouses[0]?.id ?? "")
    const [extra, setExtra] = useState(() => (!placed.length && data.legacySerial ? data.legacySerial : ""))
    const count = (t: string) => parseSerialList(t).serials.length
    const entered = placed.reduce((n, w) => n + count(lists[w.id] ?? ""), 0) + count(extra)
    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Track serial numbers</DialogTitle>
                    <DialogDescription>
                        {data.stock.total > 0
                            ? `${name} has ${data.stock.total} in stock. Enter a serial number for each unit (one a line, or scan them); stock stays the same and is the number of serials from now on.`
                            : `${name} has no stock, so tracking starts empty. Add units by serial number after this.`}
                    </DialogDescription>
                </DialogHeader>
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault()
                        const entries = [...placed.map((w) => ({ warehouseId: w.id, serials: lists[w.id] ?? "" })), ...(unplaced > 0 || (!placed.length && extra) ? [{ warehouseId: extraWarehouse, serials: extra }] : [])]
                        // Same warehouse twice (stock outside any warehouse placed into one that has some): join the lists
                        const merged = Object.values(entries.reduce<Record<string, { warehouseId: string; serials: string }>>((acc, x) => {
                            acc[x.warehouseId] = acc[x.warehouseId] ? { warehouseId: x.warehouseId, serials: `${acc[x.warehouseId].serials}\n${x.serials}` } : x
                            return acc
                        }, {}))
                        run(() => startSerialTracking(productId, merged), "Serial numbers switched on", onClose)
                    }}
                >
                    {placed.map((w) => (
                        <div key={w.id} className="space-y-2">
                            <Label htmlFor={`sn-${w.id}`}>{w.name}: {w.quantity} unit{w.quantity === 1 ? "" : "s"} <span className="font-normal text-muted-foreground">({count(lists[w.id] ?? "")} entered)</span></Label>
                            <Textarea id={`sn-${w.id}`} rows={4} value={lists[w.id] ?? ""} onChange={(e) => setLists((l) => ({ ...l, [w.id]: e.target.value }))} placeholder="Enter or scan serial numbers, one a line" />
                        </div>
                    ))}
                    {unplaced > 0 && (
                        <div className="space-y-2 rounded-lg border p-3">
                            <p className="text-sm">{unplaced} unit{unplaced === 1 ? " isn't" : "s aren't"} in any warehouse yet. Choose where {unplaced === 1 ? "it is" : "they are"} and enter {unplaced === 1 ? "its serial" : "their serials"}.</p>
                            <Select value={extraWarehouse} onValueChange={setExtraWarehouse}>
                                <SelectTrigger className="w-full" aria-label="Warehouse for these units"><SelectValue placeholder="Choose a warehouse" /></SelectTrigger>
                                <SelectContent>{data.warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                            </Select>
                            <Textarea rows={3} value={extra} onChange={(e) => setExtra(e.target.value)} aria-label="Serial numbers of these units" placeholder="Enter or scan serial numbers, one a line" />
                        </div>
                    )}
                    {data.stock.total > 0 && <p className="text-sm text-muted-foreground">{entered} of {data.stock.total} entered.</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                        <Button type="submit" disabled={pending || entered !== data.stock.total || (unplaced > 0 && !extraWarehouse)}>Switch on</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

/* ── Goods with serial numbers ── */

function SerialStock({ productId, name, data, pending, run }: { productId: string; name: string; data: ItemSerials; pending: boolean; run: Run }) {
    const [query, setQuery] = useState("")
    const [show, setShow] = useState<"stock" | "all">("stock")
    const [picked, setPicked] = useState<Set<string>>(new Set())
    const [dialog, setDialog] = useState<null | "in" | "out" | "move" | "restore">(null)

    const counts = useMemo(() => {
        const c = new Map<string, number>()
        for (const s of data.serials) c.set(s.statusLabel, (c.get(s.statusLabel) ?? 0) + 1)
        return [...c.entries()]
    }, [data.serials])
    const rows = data.serials.filter((s) => (show === "all" || ["AVAILABLE", "MAINTENANCE", "RETURNED"].includes(s.status)) && (!query.trim() || s.serialNumber.toLowerCase().includes(query.trim().toLowerCase())))
    const chosen = data.serials.filter((s) => picked.has(s.id))
    const all = (...st: string[]) => chosen.length > 0 && chosen.every((s) => st.includes(s.status))
    const clear = () => setPicked(new Set())
    const ids = chosen.map((s) => s.id)

    return (
        <section aria-labelledby="item-serials" className="rounded-lg border bg-card">
            <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div>
                    <h3 id="item-serials" className="text-base font-semibold">Serial numbers</h3>
                    <p className="text-sm text-muted-foreground">
                        {counts.length ? counts.map(([label, n]) => `${n} ${label.toLowerCase()}`).join(" · ") : "No units recorded yet."}
                    </p>
                </div>
                <RequireRole min="USER">
                    <div className="flex flex-wrap gap-2">
                        {data.serials.length === 0 && (
                            <RequireRole min="MANAGER">
                                <Button size="sm" variant="outline" disabled={pending} onClick={async () => {
                                    if (await confirmAction({ title: "Stop tracking serial numbers", description: `${name} goes back to stock counted by quantity.`, confirmLabel: "Stop tracking" })) run(() => stopSerialTracking(productId), "Serial numbers switched off")
                                }}>Stop tracking</Button>
                            </RequireRole>
                        )}
                        <Button size="sm" onClick={() => setDialog("in")} disabled={pending || data.warehouses.length === 0} title={data.warehouses.length === 0 ? "Add a warehouse in Inventory first" : undefined}>
                            <PackagePlus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Stock in
                        </Button>
                    </div>
                </RequireRole>
            </div>

            {data.serials.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
                    <div className="relative min-w-48 flex-1">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a serial number" aria-label="Find a serial number" className="h-8 pl-8" />
                    </div>
                    <ChoiceGroup label="Show" size="sm" value={show} onChange={(v) => { setShow(v); clear() }} options={[{ value: "stock", label: "In stock" }, { value: "all", label: "All units" }]} />
                </div>
            )}

            {chosen.length > 0 && (
                <RequireRole min="USER">
                    <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-4 py-2 text-sm" role="region" aria-label="Chosen serial numbers">
                        <span className="font-medium">{chosen.length} chosen</span>
                        {all("AVAILABLE", "MAINTENANCE", "RETURNED") && <Button size="sm" variant="outline" disabled={pending} onClick={() => setDialog("out")}><PackageMinus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Write off</Button>}
                        {all("AVAILABLE", "MAINTENANCE", "RETURNED") && data.warehouses.length > 1 && <Button size="sm" variant="outline" disabled={pending} onClick={() => setDialog("move")}>Move to warehouse</Button>}
                        {all("AVAILABLE", "RETURNED") && <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setSerialsMaintenance(productId, ids, true), "Sent for maintenance", clear)}>Send for maintenance</Button>}
                        {all("MAINTENANCE") && <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setSerialsMaintenance(productId, ids, false), "Back from maintenance", clear)}>Back from maintenance</Button>}
                        {all("DEFECTIVE") && <Button size="sm" variant="outline" disabled={pending} onClick={() => setDialog("restore")}>Back in stock</Button>}
                        <Button size="sm" variant="ghost" onClick={clear}>Clear</Button>
                    </div>
                </RequireRole>
            )}

            {data.serials.length > 0 && (rows.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">No serial numbers match.</p> : (
                <div className="max-h-[28rem] overflow-y-auto border-t">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-10">
                                    <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" aria-label="Choose all shown" checked={rows.length > 0 && rows.every((r) => picked.has(r.id))} onChange={(e) => setPicked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} />
                                </TableHead>
                                <TableHead>Serial number</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Warehouse</TableHead>
                                <TableHead>Rental unit</TableHead>
                                <TableHead>Notes</TableHead>
                                <TableHead className="w-10"><span className="sr-only">Remove</span></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((s) => (
                                <TableRow key={s.id}>
                                    <TableCell>
                                        <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" aria-label={`Choose ${s.serialNumber}`} checked={picked.has(s.id)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(s.id); else n.delete(s.id); return n })} />
                                    </TableCell>
                                    <TableCell className="font-medium">{s.serialNumber}</TableCell>
                                    <TableCell><StatusPill label={s.statusLabel} tone={TONE[s.status] ?? "muted"} /></TableCell>
                                    <TableCell>{s.warehouseName ?? <span className="text-muted-foreground">—</span>}</TableCell>
                                    <TableCell>{s.rentalUnit ?? <span className="text-muted-foreground">—</span>}</TableCell>
                                    <TableCell className="max-w-48 truncate text-muted-foreground" title={s.notes ?? undefined}>{s.notes}</TableCell>
                                    <TableCell>
                                        {s.status === "AVAILABLE" && !s.rentalUnit && (
                                            <RequireRole min="MANAGER">
                                                <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={async () => {
                                                    if (await confirmAction({ title: "Remove serial number", description: `Only for a serial entered by mistake: ${s.serialNumber} is removed and stock goes down by one.`, confirmLabel: "Remove", destructive: true })) run(() => deleteItemSerial(productId, s.id), "Serial number removed")
                                                }}>Remove</Button>
                                            </RequireRole>
                                        )}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            ))}

            {dialog === "in" && <StockIn productId={productId} name={name} data={data} pending={pending} run={run} onClose={() => setDialog(null)} />}
            {dialog === "out" && <WriteOff productId={productId} ids={ids} pending={pending} run={run} onClose={() => { setDialog(null); clear() }} />}
            {(dialog === "move" || dialog === "restore") && (
                <PickWarehouse
                    title={dialog === "move" ? "Move to warehouse" : "Back in stock"}
                    description={`${chosen.length} unit${chosen.length === 1 ? "" : "s"}: ${chosen.slice(0, 5).map((s) => s.serialNumber).join(", ")}${chosen.length > 5 ? "…" : ""}`}
                    warehouses={data.warehouses}
                    pending={pending}
                    onClose={() => setDialog(null)}
                    onPick={(w) => run<unknown>(() => (dialog === "move" ? transferSerials(productId, ids, w) : restoreSerials(productId, ids, w)) as Promise<ActionResult<unknown>>, dialog === "move" ? "Units moved" : "Units back in stock", () => { setDialog(null); clear() })}
                />
            )}
        </section>
    )
}

function StockIn({ productId, name, data, pending, run, onClose }: { productId: string; name: string; data: ItemSerials; pending: boolean; run: Run; onClose: () => void }) {
    const [warehouseId, setWarehouseId] = useState(data.warehouses[0]?.id ?? "")
    const [serials, setSerials] = useState("")
    const [reason, setReason] = useState("")
    const [reference, setReference] = useState("")
    const { serials: list, repeated } = parseSerialList(serials)
    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Stock in</DialogTitle>
                    <DialogDescription>New units of {name}, one serial number each. Scan them one after another, type one a line, or paste a list.</DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => addItemSerials(productId, { warehouseId, serials, reason, reference }), `${list.length} unit${list.length === 1 ? "" : "s"} added`, onClose) }}>
                    <div className="space-y-2">
                        <Label htmlFor="in-warehouse">Warehouse</Label>
                        <Select value={warehouseId} onValueChange={setWarehouseId}>
                            <SelectTrigger id="in-warehouse" className="w-full"><SelectValue placeholder="Choose a warehouse" /></SelectTrigger>
                            <SelectContent>{data.warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="in-serials">Serial numbers <span className="font-normal text-muted-foreground">({list.length})</span></Label>
                        <Textarea id="in-serials" rows={6} value={serials} onChange={(e) => setSerials(e.target.value)} placeholder="Enter or scan serial numbers, one a line" aria-invalid={repeated.length > 0} aria-describedby={repeated.length ? "in-serials-error" : undefined} />
                        {repeated.length > 0 && <p id="in-serials-error" className="text-xs text-danger">Entered twice: {repeated.slice(0, 5).join(", ")}</p>}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                            <Label htmlFor="in-reason">Reason</Label>
                            <Input id="in-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={100} placeholder="Enter the reason" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="in-ref">Reference</Label>
                            <Input id="in-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} placeholder="Enter a bill or note number" />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                        <Button type="submit" disabled={pending || !warehouseId || list.length === 0 || repeated.length > 0}>Add {list.length || ""} unit{list.length === 1 ? "" : "s"}</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

function WriteOff({ productId, ids, pending, run, onClose }: { productId: string; ids: string[]; pending: boolean; run: Run; onClose: () => void }) {
    const [reason, setReason] = useState<(typeof WRITE_OFF_REASONS)[number]>("Damaged")
    const [note, setNote] = useState("")
    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Write off {ids.length} unit{ids.length === 1 ? "" : "s"}</DialogTitle>
                    <DialogDescription>They leave stock and stay listed as written off, so their history is kept. A unit found or repaired later can come back into stock.</DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => writeOffSerials(productId, ids, note.trim() ? `${reason}: ${note.trim()}` : reason), "Units written off", onClose) }}>
                    <ChoiceGroup label="Reason" value={reason} onChange={setReason} options={WRITE_OFF_REASONS.map((r) => ({ value: r, label: r }))} />
                    <div className="space-y-2">
                        <Label htmlFor="wo-note">Note</Label>
                        <Input id="wo-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="Enter details (optional)" />
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                        <Button type="submit" variant="destructive" disabled={pending}>Write off</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

function PickWarehouse({ title, description, warehouses, pending, onClose, onPick }: { title: string; description: string; warehouses: { id: string; name: string }[]; pending: boolean; onClose: () => void; onPick: (id: string) => void }) {
    const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "")
    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (warehouseId) onPick(warehouseId) }}>
                    <div className="space-y-2">
                        <Label htmlFor="pick-warehouse">Warehouse</Label>
                        <Select value={warehouseId} onValueChange={setWarehouseId}>
                            <SelectTrigger id="pick-warehouse" className="w-full"><SelectValue placeholder="Choose a warehouse" /></SelectTrigger>
                            <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                        <Button type="submit" disabled={pending || !warehouseId}>Save</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
