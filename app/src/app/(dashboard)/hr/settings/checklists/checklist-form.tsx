"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowUp, Loader2, Plus, Sparkles, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { addStarterChecklists, deleteChecklistTemplate, saveChecklistTemplate, type ChecklistTemplateRow } from "@/app/actions/hr/checklists"
import { CHECKLIST_KINDS, TASK_OWNERS, type ChecklistKind, type TaskOwner } from "@/lib/checklists"
import { unwrap } from "@/lib/action-result"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function AddStarterChecklistsButton() {
    const router = useRouter()
    const [pending, start] = useTransition()
    return (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => {
            try {
                const { added } = unwrap(await addStarterChecklists())
                toast.success(added ? `${added} starter checklist${added === 1 ? "" : "s"} added` : "You already have the starter checklists")
                router.refresh()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The checklists couldn't be added")
            }
        })}>
            {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />} Add starter checklists
        </Button>
    )
}

type Row = { key: number; title: string; owner: TaskOwner; dueDays: string }
let seq = 0

/** A task list: task, who does it, due how many days after the start */
export function ChecklistForm({ template }: { template: ChecklistTemplateRow | null }) {
    const router = useRouter()
    const [kind, setKind] = useState<ChecklistKind>(template?.kind ?? "ONBOARDING")
    const [name, setName] = useState(template?.name ?? "")
    const [rows, setRows] = useState<Row[]>(() => (template?.items.length ? template.items : [{ title: "", owner: "HR" as TaskOwner, dueDays: 0 }]).map((i) => ({ key: ++seq, title: i.title, owner: i.owner, dueDays: String(i.dueDays) })))
    const [pending, start] = useTransition()
    const { trackProps } = useUnsavedChanges({ kind, name, rows: rows.map(({ key: _k, ...r }) => r) })

    const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
    const move = (i: number, by: number) => setRows((rs) => { const n = [...rs]; const [r] = n.splice(i, 1); n.splice(i + by, 0, r); return n })

    const save = () => start(async () => {
        try {
            unwrap(await saveChecklistTemplate(template?.id ?? null, { kind, name, items: rows.map((r) => ({ title: r.title, owner: r.owner, dueDays: Number(r.dueDays || 0) })) }))
            toast.success("Checklist saved")
            router.push("/hr/settings/checklists")
            router.refresh()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The checklist couldn't be saved")
        }
    })

    const remove = async () => {
        if (!template || !(await confirmAction({ title: "Delete this checklist?", description: "Checklists already started for people keep their tasks.", confirmLabel: "Delete" }))) return
        start(async () => {
            try {
                unwrap(await deleteChecklistTemplate(template.id))
                toast.success("Checklist deleted")
                router.push("/hr/settings/checklists")
                router.refresh()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The checklist couldn't be deleted")
            }
        })
    }

    return (
        <form {...trackProps} className="space-y-4 rounded-lg border bg-card p-4" onSubmit={(e) => { e.preventDefault(); save() }}>
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                    <Label htmlFor="cl-kind">For</Label>
                    <select id="cl-kind" className="h-9 rounded-md border bg-background px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value as ChecklistKind)}>
                        {Object.entries(CHECKLIST_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                </div>
                <div className="grid gap-1.5">
                    <Label htmlFor="cl-name">Name</Label>
                    <Input id="cl-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Name shown when starting it" required />
                </div>
            </div>
            <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Tasks <span className="font-normal text-muted-foreground">(due days count from the joining day, or the day the exit starts)</span></legend>
                {rows.map((r, i) => (
                    <div key={r.key} className="grid items-end gap-2 rounded-md border p-2 sm:grid-cols-[minmax(0,1fr)_11rem_6rem_auto]">
                        <div className="grid gap-1">
                            <Label htmlFor={`t-${r.key}`} className="text-xs">Task {i + 1}</Label>
                            <Input id={`t-${r.key}`} value={r.title} maxLength={200} onChange={(e) => set(r.key, { title: e.target.value })} placeholder="Describe the task" required />
                        </div>
                        <div className="grid gap-1">
                            <Label htmlFor={`o-${r.key}`} className="text-xs">Done by</Label>
                            <select id={`o-${r.key}`} className="h-9 rounded-md border bg-background px-2 text-sm" value={r.owner} onChange={(e) => set(r.key, { owner: e.target.value as TaskOwner })}>
                                {Object.entries(TASK_OWNERS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                            </select>
                        </div>
                        <div className="grid gap-1">
                            <Label htmlFor={`d-${r.key}`} className="text-xs">Due (days)</Label>
                            <Input id={`d-${r.key}`} type="number" min={0} max={365} step={1} value={r.dueDays} onChange={(e) => set(r.key, { dueDays: e.target.value })} />
                        </div>
                        <div className="flex gap-1">
                            <Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move task ${i + 1} up`}><ArrowUp className="h-4 w-4" /></Button>
                            <Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`Move task ${i + 1} down`}><ArrowDown className="h-4 w-4" /></Button>
                            <Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove task ${i + 1}`}><X className="h-4 w-4" /></Button>
                        </div>
                    </div>
                ))}
                <Button type="button" size="sm" variant="outline" onClick={() => setRows((rs) => [...rs, { key: ++seq, title: "", owner: "HR", dueDays: "0" }])}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add task</Button>
            </fieldset>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                {template ? <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={pending} onClick={remove}><Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Delete</Button> : <span />}
                <Button type="submit" disabled={pending}>{pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Save checklist</Button>
            </div>
        </form>
    )
}
