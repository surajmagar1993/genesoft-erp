"use client"

import type { ReactNode } from "react"
import { Download, Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatCurrency } from "@/lib/utils"
import { roundMoney } from "@/lib/gst-engine"
import { cn } from "@/lib/utils"

export type ReportCell = string | number | null
export interface ReportColumn {
    key: string
    label: string
    /** money: formatted in `currency`, right-aligned; number: right-aligned */
    kind?: "text" | "money" | "number"
}

/**
 * The frame every report shares: title, what it shows, filters (a GET form, so the period lives in the link),
 * the table with a totals row, CSV of every row and a print-friendly page (owner decision: CSV + print).
 */
export function ReportShell({ title, description, filters, columns, rows, totals, currency, csvName, empty = "Nothing to show for this period." , note }: {
    title: string
    description: string
    filters?: ReactNode
    columns: ReportColumn[]
    rows: Record<string, ReportCell>[]
    totals?: Record<string, ReportCell>
    currency: string
    csvName: string
    empty?: string
    note?: ReactNode
}) {
    // null = no value ("—"); "" = deliberately blank (e.g. days still to come on the attendance register)
    const show = (c: ReportColumn, v: ReportCell) => (v === null ? "—" : v === "" ? "" : c.kind === "money" ? formatCurrency(Number(v), currency) : c.kind === "number" ? Number(v).toLocaleString() : String(v))
    const right = (c: ReportColumn) => c.kind === "money" || c.kind === "number"

    const downloadCsv = () => {
        const esc = (v: ReportCell) => {
            const s = v === null ? "" : typeof v === "number" ? String(roundMoney(v)) : String(v)
            // A leading = + - @ (or tab / carriage return) would run as a formula in Excel
            const safe = /^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? `'${s}` : s
            return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
        }
        const lines = [columns.map((c) => esc(c.kind === "money" ? `${c.label} (${currency})` : c.label)), ...rows.map((r) => columns.map((c) => esc(r[c.key] ?? null)))]
        if (totals) lines.push(columns.map((c) => esc(totals[c.key] ?? null)))
        const blob = new Blob(["﻿" + lines.map((l) => l.join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" })
        const a = document.createElement("a")
        a.href = URL.createObjectURL(blob)
        a.download = `${csvName}.csv`
        a.click()
        URL.revokeObjectURL(a.href)
    }

    return (
        <div data-report className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-xl font-semibold">{title}</h1>
                    <p className="text-sm text-muted-foreground">{description}</p>
                </div>
                <div className="flex flex-wrap gap-2" data-print-hide>
                    <Button size="sm" variant="outline" onClick={downloadCsv} disabled={!rows.length}><Download className="mr-1.5 h-4 w-4" aria-hidden="true" /> CSV</Button>
                    <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="mr-1.5 h-4 w-4" aria-hidden="true" /> Print</Button>
                </div>
            </div>
            {filters && <div data-print-hide>{filters}</div>}
            {note}
            {rows.length === 0 ? (
                <p className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground">{empty}</p>
            ) : (
                <div className="overflow-x-auto rounded-lg border bg-card" tabIndex={0} role="region" aria-label={title}>
                    <Table>
                        <TableHeader>
                            <TableRow>{columns.map((c) => <TableHead key={c.key} className={cn(right(c) && "text-right")}>{c.label}</TableHead>)}</TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((r, i) => (
                                <TableRow key={i}>{columns.map((c) => <TableCell key={c.key} className={cn(right(c) && "text-right tabular-nums", "whitespace-nowrap")}>{show(c, r[c.key] ?? null)}</TableCell>)}</TableRow>
                            ))}
                        </TableBody>
                        {totals && (
                            <TableFooter>
                                <TableRow className="font-semibold">{columns.map((c) => <TableCell key={c.key} className={cn(right(c) && "text-right tabular-nums", "whitespace-nowrap")}>{show(c, totals[c.key] ?? null)}</TableCell>)}</TableRow>
                            </TableFooter>
                        )}
                    </Table>
                </div>
            )}
        </div>
    )
}
