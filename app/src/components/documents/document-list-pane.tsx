"use client"

import { useEffect, useState, useTransition, type ReactNode } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Download, Plus, Search, X } from "lucide-react"
import Papa from "papaparse"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ListPager } from "@/components/list-pager"
import { confirmAction } from "@/components/confirm-dialog"
import { unwrap, type ActionResult } from "@/lib/action-result"
import { cn } from "@/lib/utils"
import { useRole, type MinRole } from "@/components/auth/role-context"

/** One row of a document list */
export interface DocRow {
    id: string
    title: string
    amount: string
    subtitle: string
    status: { label: string; tone: StatusTone }
    /** A short note under the row, e.g. "Overdue by 3 days" */
    note?: { text: string; tone: StatusTone }
    /** What "Export CSV" writes for this row */
    csv: Record<string, string | number>
}

/** Coloured status text (as Zoho Books lists), readable in light and dark mode */
export type StatusTone = "muted" | "info" | "success" | "warning" | "danger"
const TONE: Record<StatusTone, string> = {
    muted: "text-muted-foreground",
    info: "text-info",
    success: "text-success",
    warning: "text-warning",
    danger: "text-danger",
}

export interface ListView { key: string; label: string }
export interface ListFilter { key: string; label: string; allLabel: string; options: { value: string; label: string }[] }
export type BulkResult = { done: number; skipped: number; problems: string[] }
export interface BulkAction {
    key: string
    label: string
    /** Past tense for the toast: "marked as sent" */
    doneLabel: string
    run: (ids: string[]) => Promise<ActionResult<BulkResult>>
    confirm?: string
    destructive?: boolean
    /** Lowest role that sees the button (the server checks too); default MANAGER for destructive actions, else USER */
    minRole?: MinRole
}

interface Props {
    /** Plural, e.g. "Invoices" (the page heading for screen readers) */
    title: string
    /** Singular, e.g. "Invoice" (pager and selection text) */
    itemLabel: string
    basePath: string
    rows: DocRow[]
    total: number
    page: number
    pageSize: number
    selectedId?: string
    views: ListView[]
    filters?: ListFilter[]
    searchLabel: string
    searchPlaceholder: string
    newHref?: string
    headerActions?: ReactNode
    csvName: string
    bulkActions?: BulkAction[]
    /** Older URL filters a saved view replaces, besides ?status= (customers: ?type=) */
    viewReplaces?: string[]
}

/**
 * The list down the left side of a document screen: saved views, search, filters, paging and bulk actions,
 * all kept in the URL so links and the browser's back button keep the user's place.
 */
export function DocumentListPane(props: Props) {
    const { title, itemLabel, basePath, rows, total, page, pageSize, selectedId, views, filters = [], searchLabel, searchPlaceholder, newHref, headerActions, csvName, bulkActions = [], viewReplaces = [] } = props
    const { can } = useRole()
    const router = useRouter()
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const [search, setSearch] = useState(searchParams.get("search") || "")
    // The selection belongs to one page of results: a new page (or filter) starts with nothing ticked
    const rowKey = rows.map((r) => r.id).join(",")
    const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>({ key: rowKey, ids: new Set() })
    const picked = selection.key === rowKey ? selection.ids : new Set<string>()
    const setPicked = (next: Set<string> | ((prev: Set<string>) => Set<string>)) =>
        setSelection((prev) => {
            const base = prev.key === rowKey ? prev.ids : new Set<string>()
            return { key: rowKey, ids: typeof next === "function" ? next(base) : next }
        })
    const [busy, startTransition] = useTransition()
    const query = searchParams.toString()
    const view = searchParams.get("view") || views[0]?.key || "all"

    const setParam = (key: string, value: string) => {
        const params = new URLSearchParams(searchParams.toString())
        if (!value || value === "all") params.delete(key)
        else params.set(key, value)
        // A saved view replaces the old ?status= filter (it would otherwise win over the view)
        // A saved view replaces the older ?status= filter (and any others this list names)
        if (key === "view") for (const k of ["status", ...viewReplaces]) params.delete(k)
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

    const toggle = (id: string) => setPicked((prev) => {
        const next = new Set(prev)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
    })
    const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id))
    const chosen = rows.filter((r) => picked.has(r.id))

    const exportCsv = () => {
        // escapeFormulae: a name like "=HYPERLINK(...)" stays text when the file is opened in a spreadsheet
        const csv = Papa.unparse(chosen.map((r) => r.csv), { escapeFormulae: true })
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
        const a = document.createElement("a")
        a.href = url
        a.download = `${csvName}-${new Date().toISOString().slice(0, 10)}.csv`
        a.click()
        URL.revokeObjectURL(url)
    }

    const runBulk = async (action: BulkAction) => {
        const ids = chosen.map((r) => r.id)
        if (action.confirm && !(await confirmAction({ title: action.label, description: action.confirm, confirmLabel: action.label, destructive: action.destructive }))) return
        startTransition(async () => {
            try {
                const res = unwrap(await action.run(ids))
                if (res.done) toast.success(`${res.done} ${res.done === 1 ? itemLabel.toLowerCase() : `${itemLabel.toLowerCase()}s`} ${action.doneLabel}`)
                if (res.skipped) toast.info(`${res.skipped} skipped (only drafts can be ${action.doneLabel})`)
                for (const p of res.problems) toast.error(p)
                setPicked(new Set())
                router.refresh()
            } catch (error) {
                toast.error(error instanceof Error ? error.message : "Something went wrong")
            }
        })
    }

    const filterSelect = (f: ListFilter, width: string) => {
        const value = searchParams.get(f.key) ?? ""
        return (
            <Select key={f.key} value={value} onValueChange={(v) => setParam(f.key, v)}>
                {/* Label given directly: Radix leaves SelectValue blank until its options mount */}
                <SelectTrigger aria-label={f.label} className={width}><SelectValue placeholder={f.allLabel}>{f.options.find((o) => o.value === value)?.label ?? f.allLabel}</SelectValue></SelectTrigger>
                <SelectContent>
                    <SelectItem value="all">{f.allLabel}</SelectItem>
                    {f.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
            </Select>
        )
    }

    return (
        <div className="flex h-full flex-col gap-3">
            <h1 className="sr-only">{title}</h1>
            <div className="flex items-center justify-between gap-2">
                <Select value={view} onValueChange={(v) => setParam("view", v === views[0]?.key ? "" : v)}>
                    <SelectTrigger aria-label={`${title}: view`} className="w-auto gap-1 border-none px-1 text-lg font-semibold shadow-none hover:bg-muted/60">
                        {/* Label given directly: Radix leaves SelectValue blank until its options mount */}
                        <SelectValue>{views.find((v) => v.key === view)?.label ?? views[0]?.label}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                        {views.map((v) => <SelectItem key={v.key} value={v.key}>{v.label}</SelectItem>)}
                    </SelectContent>
                </Select>
                <div className="flex gap-1.5">
                    {headerActions}
                    {newHref && (
                        <Button asChild>
                            <Link href={newHref}><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> New</Link>
                        </Button>
                    )}
                </div>
            </div>

            {/* One filter sits beside the search box; two or more get their own row */}
            <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <Input type="search" aria-label={searchLabel} placeholder={searchPlaceholder} className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                {filters.length === 1 && filterSelect(filters[0], "w-28 shrink-0")}
            </div>
            {filters.length > 1 && (
                <div className="grid grid-cols-2 gap-2">
                    {filters.map((f) => filterSelect(f, "w-full"))}
                </div>
            )}

            {/* Always in the page so screen readers hear the count change (modern-web-guidance: toolbar) */}
            <p role="status" className="sr-only">{chosen.length ? `${chosen.length} selected` : ""}</p>
            {/* Bulk bar: appears once something is ticked. A labelled group of ordinary buttons, not a
                role="toolbar" (that role promises a single tab stop with arrow-key movement) */}
            {chosen.length > 0 && (
                <div role="group" aria-label={`Actions for ${chosen.length} selected`} className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/60 px-2.5 py-2 text-sm">
                    <span className="font-medium">{chosen.length} selected</span>
                    <Button size="sm" variant="outline" onClick={exportCsv}><Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> Export CSV</Button>
                    {bulkActions.filter((a) => can(a.minRole ?? (a.destructive ? "MANAGER" : "USER"))).map((a) => (
                        <Button key={a.key} size="sm" variant={a.destructive ? "destructive" : "outline"} disabled={busy} onClick={() => runBulk(a)}>{a.label}</Button>
                    ))}
                    <Button size="sm" variant="ghost" className="ml-auto px-2" onClick={() => setPicked(new Set())} aria-label="Clear selection"><X className="h-4 w-4" aria-hidden="true" /></Button>
                </div>
            )}

            <nav aria-label={title} className="min-h-0 flex-1 overflow-y-auto rounded-lg border bg-card">
                {rows.length === 0 ? (
                    <p className="p-6 text-center text-sm text-muted-foreground">Nothing matches.</p>
                ) : (
                    <>
                        <label className="flex min-h-8 cursor-pointer items-center gap-2 border-b bg-muted/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground pointer-coarse:min-h-11">
                            <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))} />
                            Select all on this page
                        </label>
                        <ul className="divide-y">
                            {rows.map((r) => {
                                const selected = r.id === selectedId
                                return (
                                    <li key={r.id} className={cn("flex items-stretch", selected && "border-l-2 border-primary bg-primary/10")}>
                                        {/* The label gives the 16px box a 24px target (44px on touch screens), WCAG 2.5.8; px-2 keeps the row link 12px+ from its centre */}
                                        <label className="flex min-h-6 min-w-6 cursor-pointer items-start justify-center px-2 pt-2.5 pointer-coarse:min-w-11">
                                            <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" aria-label={`Select ${r.subtitle.split(" · ")[0]} ${r.title}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
                                        </label>
                                        <Link
                                            href={`${basePath}/${r.id}${query ? `?${query}` : ""}`}
                                            aria-current={selected ? "page" : undefined}
                                            className={cn("block min-w-0 flex-1 px-3 py-2.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none", selected && "hover:bg-transparent")}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="truncate text-sm font-semibold">{r.title}</span>
                                                <span className="shrink-0 text-sm font-semibold tabular-nums">{r.amount}</span>
                                            </div>
                                            <div className="mt-0.5 flex items-center justify-between gap-2 text-xs">
                                                <span className="truncate text-muted-foreground">{r.subtitle}</span>
                                                <span className={cn("shrink-0 text-xs font-semibold ", TONE[r.status.tone])}>{r.status.label}</span>
                                            </div>
                                            {r.note && <p className={cn("mt-0.5 text-xs font-medium", TONE[r.note.tone])}>{r.note.text}</p>}
                                        </Link>
                                    </li>
                                )
                            })}
                        </ul>
                    </>
                )}
            </nav>
            <ListPager total={total} page={page} pageSize={pageSize} label={itemLabel} />
        </div>
    )
}
