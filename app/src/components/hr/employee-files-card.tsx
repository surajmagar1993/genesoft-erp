"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { Download, FileText, FolderOpen, Loader2, Lock, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"
import { deleteEmployeeFile, employeeFileLink, listEmployeeFiles, setEmployeeFileHrOnly, uploadEmployeeFile, type EmployeeFileRow } from "@/app/actions/hr/employee-files"
import { ATTACHMENT_ACCEPT, MAX_ATTACHMENT_BYTES, formatFileSize } from "@/lib/attachments"
import { EMPLOYEE_FILE_CATEGORIES, type EmployeeFileCategory } from "@/lib/employee-files"
import { unwrap } from "@/lib/action-result"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"

/**
 * An employee's files. `employeeId` given = HR view (Full HR: everyone's files, HR-only switch);
 * none = My Space (the signed-in employee's own files, HR-only ones hidden).
 */
export function EmployeeFilesCard({ employeeId, manager = false }: { employeeId?: string; manager?: boolean }) {
    const [rows, setRows] = useState<EmployeeFileRow[] | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [category, setCategory] = useState<EmployeeFileCategory>("ID_PROOF")
    const [hrOnly, setHrOnly] = useState(false)
    const [busy, startTransition] = useTransition()
    const input = useRef<HTMLInputElement>(null)
    const key = employeeId ?? "own"

    const reload = () =>
        listEmployeeFiles(employeeId)
            .then((res) => { setRows(unwrap(res)); setLoadError(false) })
            .catch(() => setLoadError(true))
    useEffect(() => {
        let live = true
        listEmployeeFiles(employeeId)
            .then((res) => { if (live) setRows(unwrap(res)) })
            .catch(() => { if (live) setLoadError(true) })
        return () => { live = false }
    }, [employeeId])

    const run = (work: () => Promise<void>, fallback: string) =>
        startTransition(async () => {
            try {
                await work()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : fallback)
            }
        })

    const upload = (file: File) => {
        if (file.size > MAX_ATTACHMENT_BYTES) return void toast.error("A file can be up to 4 MB")
        run(async () => {
            const form = new FormData()
            if (employeeId) form.set("employeeId", employeeId)
            form.set("category", category)
            form.set("hrOnly", String(manager && hrOnly))
            form.set("file", file)
            unwrap(await uploadEmployeeFile(form))
            toast.success(`${file.name} uploaded`)
            await reload()
        }, "The file couldn't be uploaded")
    }

    const open = (row: EmployeeFileRow) => run(async () => { window.location.assign(unwrap(await employeeFileLink(row.id)).url) }, "The file couldn't be opened")

    const remove = async (row: EmployeeFileRow) => {
        if (!(await confirmAction({ title: "Delete this file?", description: `${row.name} will be deleted.`, confirmLabel: "Delete" }))) return
        run(async () => {
            unwrap(await deleteEmployeeFile(row.id))
            toast.success("File deleted")
            await reload()
        }, "The file couldn't be deleted")
    }

    const toggleHrOnly = (row: EmployeeFileRow, on: boolean) => {
        setRows((r) => r?.map((x) => (x.id === row.id ? { ...x, hrOnly: on } : x)) ?? r)
        run(async () => {
            try {
                unwrap(await setEmployeeFileHrOnly(row.id, on))
            } catch (err) {
                await reload()
                throw err
            }
        }, "That change wasn't saved")
    }

    return (
        <section aria-labelledby={`files-${key}`} className="rounded-lg border bg-card p-4 space-y-3">
            <h2 id={`files-${key}`} className="flex items-center gap-2 text-sm font-semibold">
                <FolderOpen className="h-4 w-4" aria-hidden="true" /> {employeeId ? "Files" : "My files"}
            </h2>
            <div className="flex flex-wrap items-end gap-3">
                <label className="grid gap-1 text-xs font-medium">
                    Kind of file
                    <select className="h-9 rounded-md border bg-background px-2 text-sm" value={category} onChange={(e) => setCategory(e.target.value as EmployeeFileCategory)}>
                        {Object.entries(EMPLOYEE_FILE_CATEGORIES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                </label>
                {manager && (
                    <label className="flex h-9 items-center gap-1.5 text-xs">
                        <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={hrOnly} onChange={(e) => setHrOnly(e.target.checked)} />
                        HR only (the employee won&apos;t see it)
                    </label>
                )}
                <input ref={input} type="file" accept={ATTACHMENT_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f) }} />
                <Button size="sm" variant="outline" disabled={busy || !rows} onClick={() => input.current?.click()}>
                    {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />} Upload file
                </Button>
            </div>

            {loadError ? (
                <p className="text-sm text-muted-foreground">The files couldn&apos;t be loaded. <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setLoadError(false); reload() }}>Try again</button></p>
            ) : !rows ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
            ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No files yet. PDF, images, Word or Excel, up to 4 MB each.</p>
            ) : (
                <ul className="divide-y">
                    {rows.map((row) => (
                        <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate" title={row.name}>{row.name}</span>
                            <span className="text-xs text-muted-foreground">{EMPLOYEE_FILE_CATEGORIES[row.category as EmployeeFileCategory] ?? row.category}</span>
                            <span className="text-xs text-muted-foreground tabular-nums">{formatFileSize(row.size)}</span>
                            {manager ? (
                                <label className="flex items-center gap-1.5 text-xs">
                                    <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={row.hrOnly} disabled={busy} onChange={(e) => toggleHrOnly(row, e.target.checked)} />
                                    HR only
                                </label>
                            ) : row.hrOnly ? <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-label="HR only" /> : null}
                            <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busy} onClick={() => open(row)} aria-label={`Download ${row.name}`}>
                                <Download className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            {row.canDelete && (
                                <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busy} onClick={() => remove(row)} aria-label={`Delete ${row.name}`}>
                                    <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
