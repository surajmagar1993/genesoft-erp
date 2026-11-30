"use client"

import { useState } from "react"
import { Search } from "lucide-react"
import type { OrgPerson } from "@/app/actions/hr/organization"
import { Input } from "@/components/ui/input"

/** Everyone, searchable by name, role or department */
export function Directory({ people }: { people: OrgPerson[] }) {
    const [q, setQ] = useState("")
    const needle = q.trim().toLowerCase()
    const shown = needle ? people.filter((p) => [p.name, p.designation, p.department, p.email].some((v) => v?.toLowerCase().includes(needle))) : people
    return (
        <div className="space-y-3">
            <div className="relative max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input type="search" aria-label="Search people" placeholder="Search name, role or department" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
            </div>
            <p className="sr-only" role="status">{shown.length} {shown.length === 1 ? "person" : "people"}</p>
            {shown.length === 0 ? (
                <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{people.length ? "Nobody matches." : "No employees yet."}</p>
            ) : (
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {shown.map((p) => (
                        <li key={p.id} className="rounded-lg border bg-card p-4">
                            <p className="font-semibold">{p.name}</p>
                            <p className="text-sm text-muted-foreground">{[p.designation, p.department].filter(Boolean).join(" · ") || "—"}</p>
                            {p.managerName && <p className="text-xs text-muted-foreground">Reports to {p.managerName}</p>}
                            <a href={`mailto:${p.email}`} className="mt-1 inline-block break-all text-sm text-primary underline-offset-4 hover:underline">{p.email}</a>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
