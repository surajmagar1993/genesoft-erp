"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { Download, FileText, Loader2, Paperclip, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { attachmentLink, deleteAttachment, listAttachments, setAttachmentEmail, uploadAttachment, type AttachmentRow } from "@/app/actions/attachments"
import { ATTACHMENT_ACCEPT, MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, emailableKind, formatFileSize, type AttachmentKind } from "@/lib/attachments"
import { unwrap } from "@/lib/action-result"
import { useRole } from "@/components/auth/role-context"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"

/** Files kept with an invoice, quote, order or bill; sales documents can send them with their email */
export function AttachmentsCard({ kind, docId }: { kind: AttachmentKind; docId: string }) {
    const { can } = useRole()
    const canEdit = can("USER")
    const canDelete = can("MANAGER") // deletes are for managers, like the documents themselves
    const [rows, setRows] = useState<AttachmentRow[] | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [busy, startTransition] = useTransition()
    const input = useRef<HTMLInputElement>(null)
    const emailable = emailableKind(kind)

    const reload = () =>
        listAttachments(kind, docId)
            .then((res) => { setRows(unwrap(res)); setLoadError(false) })
            .catch(() => setLoadError(true))
    useEffect(() => {
        let live = true
        listAttachments(kind, docId)
            .then((res) => { if (live) setRows(unwrap(res)) })
            .catch(() => { if (live) setLoadError(true) })
        return () => { live = false }
    }, [kind, docId])

    const upload = (file: File) => {
        if (file.size > MAX_ATTACHMENT_BYTES) {
            toast.error("A file can be up to 4 MB")
            return
        }
        startTransition(async () => {
            try {
                const form = new FormData()
                form.set("kind", kind)
                form.set("docId", docId)
                form.set("file", file)
                unwrap(await uploadAttachment(form))
                toast.success(`${file.name} attached`)
                await reload()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The file couldn't be attached")
            }
        })
    }

    const open = (row: AttachmentRow) =>
        startTransition(async () => {
            try {
                window.location.assign(unwrap(await attachmentLink(row.id)).url)
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The file couldn't be opened")
            }
        })

    const remove = async (row: AttachmentRow) => {
        if (!(await confirmAction({ title: "Delete this file?", description: `${row.name} will be removed from this document.`, confirmLabel: "Delete" }))) return
        startTransition(async () => {
            try {
                unwrap(await deleteAttachment(row.id))
                toast.success("File deleted")
                await reload()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The file couldn't be deleted")
            }
        })
    }

    const toggleEmail = (row: AttachmentRow, on: boolean) => {
        setRows((r) => r?.map((x) => (x.id === row.id ? { ...x, sendWithEmail: on } : x)) ?? r)
        startTransition(async () => {
            try {
                unwrap(await setAttachmentEmail(row.id, on))
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "That change wasn't saved")
                await reload()
            }
        })
    }

    const full = (rows?.length ?? 0) >= MAX_ATTACHMENTS
    return (
        <section aria-labelledby={`attachments-${docId}`} className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={`attachments-${docId}`} className="flex items-center gap-2 text-sm font-semibold">
                    <Paperclip className="h-4 w-4" aria-hidden="true" /> Attachments
                    {rows && rows.length > 0 && <span className="font-normal text-muted-foreground">({rows.length} of {MAX_ATTACHMENTS})</span>}
                </h2>
                {canEdit && (
                    <>
                        <input
                            ref={input}
                            type="file"
                            accept={ATTACHMENT_ACCEPT}
                            className="sr-only"
                            tabIndex={-1}
                            aria-hidden="true"
                            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f) }}
                        />
                        <Button size="sm" variant="outline" disabled={busy || full || !rows} onClick={() => input.current?.click()} title={full ? `Up to ${MAX_ATTACHMENTS} files` : undefined}>
                            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Paperclip className="mr-1.5 h-4 w-4" aria-hidden="true" />} Attach file
                        </Button>
                    </>
                )}
            </div>

            {loadError ? (
                <p className="text-sm text-muted-foreground">The files couldn&apos;t be loaded. <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setLoadError(false); reload() }}>Try again</button></p>
            ) : !rows ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
            ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No files yet. PDF, images, Word or Excel, up to 4 MB each{emailable ? "; they can go out with the email" : ""}.</p>
            ) : (
                <ul className="divide-y">
                    {rows.map((row) => (
                        <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate" title={row.name}>{row.name}</span>
                            <span className="text-xs text-muted-foreground tabular-nums">{formatFileSize(row.size)}</span>
                            {emailable && (
                                <label className="flex items-center gap-1.5 text-xs">
                                    <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={row.sendWithEmail} disabled={!canEdit || busy} onChange={(e) => toggleEmail(row, e.target.checked)} />
                                    Send with email
                                </label>
                            )}
                            <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busy} onClick={() => open(row)} aria-label={`Download ${row.name}`}>
                                <Download className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            {canDelete && (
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
