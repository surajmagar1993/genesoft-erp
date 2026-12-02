"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Plus, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { deleteApprovalRule, saveApprovalRule, type ApprovalRuleRow } from "@/app/actions/approvals"
import { unwrap } from "@/lib/action-result"
import { formatCurrency } from "@/lib/utils"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

// Same names as src/lib/approvals.ts (server-only file)
const DOCS: [string, string][] = [["EXPENSE", "Expenses"], ["BILL", "Bills"], ["PURCHASE_ORDER", "Purchase orders"], ["TIMESHEET", "Timesheets"]]
const APPROVERS: [string, string][] = [["MODULE_MANAGER", "A manager of the module (Full access)"], ["ADMIN", "Any admin"], ["EMPLOYEE_MANAGER", "The submitter's own manager"], ["PERSON", "A person"]]
type Step = { approver: string; userId: string }

export function RulesEditor({ rules, users, currency }: { rules: ApprovalRuleRow[]; users: { id: string; name: string }[]; currency: string }) {
    const router = useRouter()
    const [busy, start] = useTransition()
    const [form, setForm] = useState<{ id: string | null; docType: string; minAmount: string; steps: Step[] } | null>(null)
    const label = (s: { approver: string; userId?: string | null }) => (s.approver === "PERSON" ? users.find((u) => u.id === s.userId)?.name ?? "A person" : APPROVERS.find(([k]) => k === s.approver)?.[1] ?? s.approver)

    const save = () => form && start(async () => {
        try {
            unwrap(await saveApprovalRule(form.id, { docType: form.docType, minAmount: Number(form.minAmount || 0), steps: form.steps.map((s) => ({ approver: s.approver, userId: s.approver === "PERSON" ? s.userId : null })) }))
            toast.success("Rule saved")
            setForm(null)
            router.refresh()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The rule couldn't be saved")
        }
    })
    const remove = async (r: ApprovalRuleRow) => {
        if (!(await confirmAction({ title: "Delete this rule?", description: "Documents already waiting keep their levels.", confirmLabel: "Delete" }))) return
        start(async () => {
            try {
                unwrap(await deleteApprovalRule(r.id))
                toast.success("Rule deleted")
                router.refresh()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "The rule couldn't be deleted")
            }
        })
    }

    return (
        <div className="space-y-4">
            {DOCS.map(([doc, docLabel]) => {
                const mine = rules.filter((r) => r.docType === doc)
                return (
                    <section key={doc} aria-labelledby={`rules-${doc}`} className="space-y-2 rounded-lg border bg-card p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 id={`rules-${doc}`} className="text-sm font-semibold">{docLabel}</h2>
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => setForm({ id: null, docType: doc, minAmount: "0", steps: [{ approver: "MODULE_MANAGER", userId: "" }] })}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add rule</Button>
                        </div>
                        {mine.length === 0 ? <p className="text-sm text-muted-foreground">No rules: {docLabel.toLowerCase()} don&apos;t need approving.</p> : (
                            <ul className="divide-y text-sm">
                                {mine.map((r) => (
                                    <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                                        <span className="min-w-40 font-medium tabular-nums">{doc === "TIMESHEET" ? "Every timesheet" : `From ${currency ? formatCurrency(r.minAmount, currency) : r.minAmount}`}</span>
                                        <span className="min-w-0 flex-1">{r.steps.map((s, i) => `${i + 1}. ${label(s)}`).join(" → ")}</span>
                                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setForm({ id: r.id, docType: r.docType, minAmount: String(r.minAmount), steps: r.steps.map((s) => ({ approver: s.approver, userId: s.userId ?? "" })) })}>Edit</Button>
                                        <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busy} onClick={() => remove(r)} aria-label={`Delete the ${docLabel.toLowerCase()} rule from ${r.minAmount}`}><Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" /></Button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {form?.docType === doc && (
                            <form className="space-y-3 rounded-md border p-3" onSubmit={(e) => { e.preventDefault(); save() }}>
                                {doc !== "TIMESHEET" && (
                                    <div className="grid max-w-xs gap-1.5">
                                        <Label htmlFor={`min-${doc}`}>From this amount ({currency})</Label>
                                        <Input id={`min-${doc}`} type="number" min="0" step="0.01" required value={form.minAmount} onChange={(e) => setForm({ ...form, minAmount: e.target.value })} />
                                    </div>
                                )}
                                {form.steps.map((s, i) => (
                                    <div key={i} className="flex flex-wrap items-end gap-2">
                                        <div className="grid gap-1.5">
                                            <Label htmlFor={`ap-${doc}-${i}`}>Level {i + 1} approved by</Label>
                                            <select id={`ap-${doc}-${i}`} className="h-9 rounded-md border bg-background px-2 text-sm" value={s.approver} onChange={(e) => setForm({ ...form, steps: form.steps.map((x, j) => (j === i ? { ...x, approver: e.target.value } : x)) })}>
                                                {APPROVERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                                            </select>
                                        </div>
                                        {s.approver === "PERSON" && (
                                            <div className="grid gap-1.5">
                                                <Label htmlFor={`ap-u-${doc}-${i}`}>Person</Label>
                                                <select id={`ap-u-${doc}-${i}`} required className="h-9 rounded-md border bg-background px-2 text-sm" value={s.userId} onChange={(e) => setForm({ ...form, steps: form.steps.map((x, j) => (j === i ? { ...x, userId: e.target.value } : x)) })}>
                                                    <option value="">Choose a member</option>
                                                    {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                                                </select>
                                            </div>
                                        )}
                                        {form.steps.length > 1 && <Button type="button" size="icon" variant="ghost" className="h-9 w-9" onClick={() => setForm({ ...form, steps: form.steps.filter((_, j) => j !== i) })} aria-label={`Remove level ${i + 1}`}><X className="h-4 w-4" /></Button>}
                                    </div>
                                ))}
                                <div className="flex flex-wrap gap-2">
                                    {form.steps.length < 3 && <Button type="button" size="sm" variant="outline" onClick={() => setForm({ ...form, steps: [...form.steps, { approver: "ADMIN", userId: "" }] })}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add level</Button>}
                                    <Button type="submit" size="sm" disabled={busy}>Save rule</Button>
                                    <Button type="button" size="sm" variant="ghost" onClick={() => setForm(null)}>Cancel</Button>
                                </div>
                            </form>
                        )}
                    </section>
                )
            })}
        </div>
    )
}
