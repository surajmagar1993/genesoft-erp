"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Trash2, Upload } from "lucide-react"
import Papa from "papaparse"
import { toast } from "sonner"
import { deleteHoliday, importHolidays, saveHoliday } from "@/app/actions/hr/holidays"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

export function AddHolidayForm({ year }: { year: number }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const empty = { date: "", name: "", isOptional: false }
    const [f, setF] = useState(empty)
    return (
        <form
            aria-label="Add a holiday"
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
                e.preventDefault()
                start(async () => {
                    try {
                        unwrap(await saveHoliday(f))
                        toast.success("Holiday added")
                        setF(empty)
                        router.refresh()
                    } catch (err) {
                        toast.error(errorMessage(err))
                    }
                })
            }}
        >
            <div className="space-y-1">
                <Label htmlFor="hd-date">Date</Label>
                <Input id="hd-date" type="date" required min={`${year}-01-01`} max={`${year}-12-31`} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className="w-40" />
            </div>
            <div className="space-y-1">
                <Label htmlFor="hd-name">Holiday</Label>
                <Input id="hd-name" required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Name of the holiday" className="w-56" />
            </div>
            <label className="flex h-9 items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-primary" checked={f.isOptional} onChange={(e) => setF({ ...f, isOptional: e.target.checked })} />
                Optional
            </label>
            <Button type="submit" disabled={pending}>Add</Button>
        </form>
    )
}

/** CSV with columns date (yyyy-mm-dd), name and optionally optional (yes/no) */
export function ImportHolidaysButton() {
    const router = useRouter()
    const input = useRef<HTMLInputElement>(null)
    const [pending, start] = useTransition()
    return (
        <>
            <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ""
                if (!file) return
                Papa.parse<Record<string, string>>(file, {
                    header: true, skipEmptyLines: true, transformHeader: (h) => h.trim().toLowerCase(),
                    complete: (res) => start(async () => {
                        try {
                            const out = unwrap(await importHolidays(res.data.map((r) => ({ date: r.date ?? "", name: r.name ?? r.holiday ?? "", optional: r.optional }))))
                            toast.success(`${out.added} holiday${out.added === 1 ? "" : "s"} added${out.skipped ? `, ${out.skipped} already there` : ""}`)
                            if (out.problems.length) toast.error(out.problems.join("\n"))
                            router.refresh()
                        } catch (err) {
                            toast.error(errorMessage(err))
                        }
                    }),
                })
            }} />
            <Button type="button" variant="outline" disabled={pending} onClick={() => input.current?.click()} title="CSV with columns date (yyyy-mm-dd), name, optional (yes/no)">
                <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" /> Import CSV
            </Button>
        </>
    )
}

export function DeleteHolidayButton({ id, name }: { id: string; name: string }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    return (
        <Button variant="ghost" size="icon" aria-label={`Remove ${name}`} disabled={pending} onClick={async () => {
            if (!(await confirmAction(`Remove ${name}? Leave already taken over it isn't recounted.`))) return
            start(async () => {
                try {
                    unwrap(await deleteHoliday(id))
                    toast.success("Holiday removed")
                    router.refresh()
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            <Trash2 className="h-4 w-4" />
        </Button>
    )
}
