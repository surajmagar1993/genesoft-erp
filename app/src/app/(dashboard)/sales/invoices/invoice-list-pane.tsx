"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Palette, Plus, Search } from "lucide-react"
import type { InvoiceDB } from "@/app/actions/sales/invoices"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ListPager } from "@/components/list-pager"
import { cn } from "@/lib/utils"
import { INVOICE_STATUS, formatDocDate, formatMoney } from "./invoice-status"

interface Props {
    invoices: InvoiceDB[]
    total: number
    page: number
    pageSize: number
    /** The invoice open on the right, if any */
    selectedId?: string
}

/** The invoice list down the left side; picking one opens it beside the list and keeps the filters */
export function InvoiceListPane({ invoices, total, page, pageSize, selectedId }: Props) {
    const router = useRouter()
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const [search, setSearch] = useState(searchParams.get("search") || "")
    const query = searchParams.toString()

    const setParam = (key: string, value: string) => {
        const params = new URLSearchParams(searchParams.toString())
        if (!value || value === "all") params.delete(key)
        else params.set(key, value)
        params.delete("page")
        router.push(`${pathname}?${params.toString()}`)
    }

    useEffect(() => {
        const t = setTimeout(() => {
            if (search !== (searchParams.get("search") || "")) setParam("search", search)
        }, 400)
        return () => clearTimeout(t)
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed text starts a search
    }, [search])

    return (
        <div className="flex h-full flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
                <h1 className="text-xl font-semibold tracking-tight">Invoices</h1>
                <div className="flex gap-1.5">
                    <Button asChild variant="outline" size="icon" className="h-9 w-9" aria-label="Invoice templates">
                        <Link href="/sales/invoices/templates"><Palette className="h-4 w-4" /></Link>
                    </Button>
                    <Button asChild size="sm" className="h-9">
                        <Link href="/sales/invoices/new"><Plus className="mr-1 h-4 w-4" /> New</Link>
                    </Button>
                </div>
            </div>

            <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                    type="search"
                    aria-label="Search invoices"
                    placeholder="Search number or customer"
                    className="pl-8"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </div>
            <div className="grid grid-cols-2 gap-2">
                <Select value={searchParams.get("type") ?? ""} onValueChange={(v) => setParam("type", v)}>
                    <SelectTrigger aria-label="Filter by type" className="h-9 w-full"><SelectValue placeholder="All types" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">All types</SelectItem>
                        <SelectItem value="TAX_INVOICE">Tax invoices</SelectItem>
                        <SelectItem value="PROFORMA">Proforma</SelectItem>
                    </SelectContent>
                </Select>
                <Select value={searchParams.get("status") ?? ""} onValueChange={(v) => setParam("status", v)}>
                    <SelectTrigger aria-label="Filter by status" className="h-9 w-full"><SelectValue placeholder="All statuses" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">All statuses</SelectItem>
                        {Object.entries(INVOICE_STATUS).map(([k, v]) => (
                            <SelectItem key={k} value={k}>{v.label}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            <nav aria-label="Invoices" className="min-h-0 flex-1 overflow-y-auto rounded-lg border bg-card">
                {invoices.length === 0 ? (
                    <p className="p-6 text-center text-sm text-muted-foreground">No invoices match.</p>
                ) : (
                    <ul className="divide-y">
                        {invoices.map((inv) => {
                            const status = INVOICE_STATUS[inv.status] ?? INVOICE_STATUS.DRAFT
                            const selected = inv.id === selectedId
                            return (
                                <li key={inv.id}>
                                    <Link
                                        href={`/sales/invoices/${inv.id}${query ? `?${query}` : ""}`}
                                        aria-current={selected ? "page" : undefined}
                                        className={cn(
                                            "block px-3 py-2.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none",
                                            selected && "bg-primary/10 hover:bg-primary/10 border-l-2 border-primary"
                                        )}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="truncate text-sm font-semibold">{inv.customer_name}</span>
                                            <span className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(Number(inv.total || 0), inv.currency_code)}</span>
                                        </div>
                                        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                            <span className="truncate">
                                                {inv.invoice_number} · {formatDocDate(inv.invoice_date)}
                                                {inv.type === "PROFORMA" && " · Proforma"}
                                            </span>
                                            <Badge variant={status.variant} className="h-5 shrink-0 px-1.5 text-[11px]">{status.label}</Badge>
                                        </div>
                                    </Link>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </nav>
            <ListPager total={total} page={page} pageSize={pageSize} label="Invoice" />
        </div>
    )
}
