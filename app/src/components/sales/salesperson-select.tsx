"use client"

import { toast } from "sonner"
import { useEffect, useState } from "react"
import { getSalespeople, type Salesperson } from "@/app/actions/sales/salespeople"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const NONE = "NONE"

/** Picks the team member credited with a sale (invoices, quotes, orders) */
export function SalespersonSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
    const [people, setPeople] = useState<Salesperson[]>([])
    // Loads again when the value is someone not in the list (an edit page's saved salesperson who has
    // since left), so they still show on their old documents
    const [loadedFor, setLoadedFor] = useState<string | null>(null)
    useEffect(() => {
        if (loadedFor === value) return
        if (loadedFor !== null && (!value || people.some((p) => p.id === value))) return
        getSalespeople(value || null)
            .then((rows) => { setPeople(rows); setLoadedFor(value) })
            .catch(() => { setPeople([]); setLoadedFor(value); toast.error("Couldn't load your team for the Salesperson list. Reload the page to try again.") })
    }, [value, loadedFor, people])

    const current = people.find((p) => p.id === value)
    return (
        <div className="space-y-2">
            <Label htmlFor="salesperson">Salesperson</Label>
            <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? "" : v)}>
                <SelectTrigger id="salesperson" className="w-full">
                    {/* Label given directly: the closed list doesn't always fill it */}
                    <SelectValue>{value ? (current ? current.name + (current.active ? "" : " (inactive)") : loadedFor === value ? "Unknown member" : "Loading…") : "None"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={NONE}>None</SelectItem>
                    {people.map((p) => (
                        <SelectItem key={p.id} value={p.id} disabled={!p.active && p.id !== value}>
                            {p.name}{p.active ? "" : " (inactive)"}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    )
}
