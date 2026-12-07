"use client"

import { useMemo, useState, type ChangeEvent, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { createRentalUnitsBulk } from "@/app/actions/rental"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"
import { parseSerialList } from "@/lib/serial-list"

type Item = { id: string; name: string; category: string | null; description: string | null; room: number }

const NONE = "none"
const MAX_FILE = 1_000_000

/** Rental fleet → Add units in bulk: one unit per serial number, pasted or read from a file (RENTAL_INVOICES_PLAN.md Step 4) */
export function BulkUnitsForm({ items }: { items: Item[] }) {
    const router = useRouter()
    const [form, setForm] = useState({ productId: NONE, name: "", category: "", dailyRate: "", description: "", serials: "" })
    const [saving, setSaving] = useState(false)
    const { leave, trackProps } = useUnsavedChanges(form)
    const item = items.find((i) => i.id === form.productId)
    const list = useMemo(() => parseSerialList(form.serials), [form.serials])
    const tooMany = !!item && list.serials.length > item.room

    const pickItem = (id: string) => {
        const i = items.find((x) => x.id === id)
        setForm((f) => ({ ...f, productId: id, ...(i ? { name: i.name, category: i.category?.trim() || f.category, description: i.description?.trim() || f.description } : {}) }))
    }

    const readFile = async (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        e.target.value = ""
        if (!file) return
        if (file.size > MAX_FILE) return toast.error("Choose a file under 1 MB")
        const text = await file.text()
        setForm((f) => ({ ...f, serials: f.serials.trim() ? `${f.serials.trim()}\n${text}` : text }))
    }

    const submit = async (e: FormEvent) => {
        e.preventDefault()
        setSaving(true)
        try {
            const res = unwrap(await createRentalUnitsBulk({
                productId: form.productId === NONE ? null : form.productId,
                name: form.name,
                category: form.category,
                dailyRate: Number(form.dailyRate || 0),
                description: form.description,
                serials: form.serials,
            }))
            toast.success(res.count === 1 ? `Unit ${res.first} added` : `${res.count} units added (${res.first} to ${res.last})`)
            router.push("/sales/rental")
        } catch (err) {
            toast.error(errorMessage(err))
            setSaving(false)
        }
    }

    return (
        <div className="flex-1 space-y-6 p-4 pt-6 sm:p-8" {...trackProps}>
            <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="icon" onClick={() => leave("/sales/rental")} aria-label="Back to rentals"><ArrowLeft className="h-4 w-4" /></Button>
                <div>
                    <h1 className="text-xl font-semibold">Add units in bulk</h1>
                    <p className="text-sm text-muted-foreground">One rental unit for each serial number.</p>
                </div>
            </div>

            <form onSubmit={submit} className="grid max-w-3xl gap-6" aria-label="Units to add">
                <section className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2" aria-labelledby="bulk-what">
                    <h2 id="bulk-what" className="text-sm font-semibold sm:col-span-2">1. What the units are</h2>
                    <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="bulk-item">Inventory item <span className="font-normal text-muted-foreground">(optional)</span></Label>
                        <Select value={form.productId} onValueChange={pickItem}>
                            <SelectTrigger id="bulk-item" aria-describedby="bulk-item-hint"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={NONE}>Not kept in inventory</SelectItem>
                                {items.map((i) => <SelectItem key={i.id} value={i.id}>{`${i.name} · room for ${i.room}`}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        <p id="bulk-item-hint" className="text-xs text-muted-foreground">Units of an item leave its stock while out on rent. An item can have one unit for each piece in stock.</p>
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="bulk-name">Unit name</Label>
                        <Input id="bulk-name" name="name" required maxLength={200} autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="bulk-category">Category</Label>
                        <Input id="bulk-category" name="category" required maxLength={100} autoComplete="off" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="bulk-rate">Daily rate</Label>
                        <Input id="bulk-rate" name="dailyRate" type="number" inputMode="decimal" min="0" step="0.01" required value={form.dailyRate} onChange={(e) => setForm({ ...form, dailyRate: e.target.value })} />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="bulk-desc">Description <span className="font-normal text-muted-foreground">(optional)</span></Label>
                        <Textarea id="bulk-desc" name="description" rows={2} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                    </div>
                </section>

                <section className="space-y-3 rounded-lg border bg-card p-4" aria-labelledby="bulk-serials">
                    <h2 id="bulk-serials" className="text-sm font-semibold">2. Serial numbers</h2>
                    <div className="space-y-1.5">
                        <Label htmlFor="bulk-list">Serial numbers, one a line or separated by commas</Label>
                        <Textarea id="bulk-list" name="serials" rows={10} required className="font-mono" value={form.serials} onChange={(e) => setForm({ ...form, serials: e.target.value })} aria-describedby="bulk-count" />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <Label htmlFor="bulk-file" className="text-sm font-normal text-muted-foreground">Or add them from a text or CSV file</Label>
                        <Input id="bulk-file" type="file" accept=".txt,.csv,text/plain,text/csv" className="w-auto" onChange={readFile} />
                    </div>
                    <p id="bulk-count" aria-live="polite" className={tooMany || list.repeated.length ? "text-sm text-red-700 dark:text-red-400" : "text-sm text-muted-foreground"}>
                        {list.serials.length} serial number{list.serials.length === 1 ? "" : "s"}
                        {list.repeated.length ? `. Listed twice: ${list.repeated.slice(0, 5).join(", ")}` : ""}
                        {tooMany ? `. ${item!.name} has room for ${item!.room}` : ""}
                    </p>
                </section>

                <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={saving || !list.serials.length || tooMany || list.repeated.length > 0}>
                        {saving ? "Adding…" : `Add ${list.serials.length || ""} unit${list.serials.length === 1 ? "" : "s"}`.replace("  ", " ")}
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => leave("/sales/rental")}>Cancel</Button>
                </div>
            </form>
        </div>
    )
}
