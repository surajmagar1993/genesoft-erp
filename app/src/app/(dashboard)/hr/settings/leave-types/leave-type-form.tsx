"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { deleteLeaveType, saveLeaveType, type LeaveTypeInput } from "@/app/actions/hr/leave-types"
import type { LeaveTypeRow } from "@/lib/leave-types"
import { confirmAction } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

/** Add or edit a leave type (full page). `policies`: the plan includes allowances and carry forward */
export function LeaveTypeForm({ type, policies, canEdit }: { type: LeaveTypeRow | null; policies: boolean; canEdit: boolean }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [f, setF] = useState<LeaveTypeInput>({
        id: type?.id,
        name: type?.name ?? "",
        code: type?.code ?? "",
        color: type?.color ?? null,
        isPaid: type?.isPaid ?? true,
        yearlyDays: type?.yearlyDays ?? 0,
        accrual: type?.accrual ?? "YEARLY",
        carryForwardDays: type?.carryForwardDays ?? 0,
        allowHalfDay: type?.allowHalfDay ?? true,
        documentAfterDays: type?.documentAfterDays ?? null,
        isActive: type?.isActive ?? true,
    })
    const set = <K extends keyof LeaveTypeInput>(k: K, v: LeaveTypeInput[K]) => setF((s) => ({ ...s, [k]: v }))

    const save = (e: React.FormEvent) => {
        e.preventDefault()
        start(async () => {
            try {
                unwrap(await saveLeaveType(f))
                toast.success(type ? "Leave type saved" : "Leave type added")
                router.push("/hr/settings/leave-types")
            } catch (err) {
                toast.error(errorMessage(err))
            }
        })
    }
    const remove = async () => {
        if (!type || !(await confirmAction(`Delete ${type.name}? This can't be undone.`))) return
        start(async () => {
            try {
                unwrap(await deleteLeaveType(type.id))
                toast.success("Leave type deleted")
                router.push("/hr/settings/leave-types")
            } catch (err) {
                toast.error(errorMessage(err))
            }
        })
    }

    return (
        <form onSubmit={save} className="mx-auto max-w-2xl space-y-4">
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to leave types">
                    <Link href="/hr/settings/leave-types"><ArrowLeft className="h-4 w-4" /></Link>
                </Button>
                <h1 className="text-xl font-semibold">{type ? type.name : "New leave type"}</h1>
            </div>
            <fieldset disabled={!canEdit || pending} className="space-y-4 rounded-lg border bg-card p-4">
                {!canEdit && <p className="text-sm text-muted-foreground">Only managers can change leave types.</p>}
                <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
                    <div className="space-y-1">
                        <Label htmlFor="lt-name">Name</Label>
                        <Input id="lt-name" value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={60} required placeholder="Name of the leave type" />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="lt-code">Code</Label>
                        <Input id="lt-code" value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} maxLength={10} required placeholder="Short code" aria-describedby="lt-code-hint" />
                        <p id="lt-code-hint" className="text-xs text-muted-foreground">Letters or digits, shown in lists</p>
                    </div>
                </div>
                <label className="flex items-center justify-between gap-3 text-sm">
                    <span><span className="font-medium">Paid leave</span><span className="block text-muted-foreground">Unpaid days are deducted in payroll (loss of pay).</span></span>
                    <Switch checked={f.isPaid} onCheckedChange={(v) => set("isPaid", v)} aria-label="Paid leave" />
                </label>
                {policies && f.isPaid && (
                    <div className="grid gap-4 sm:grid-cols-3">
                        <div className="space-y-1">
                            <Label htmlFor="lt-days">Days a year</Label>
                            <Input id="lt-days" type="number" min={0} max={366} step={0.5} value={f.yearlyDays} onChange={(e) => set("yearlyDays", Number(e.target.value))} />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="lt-accrual">Given</Label>
                            <Select value={f.accrual} onValueChange={(v) => set("accrual", v as LeaveTypeInput["accrual"])}>
                                <SelectTrigger id="lt-accrual" className="w-full"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="YEARLY">Once a year</SelectItem>
                                    <SelectItem value="MONTHLY">Monthly</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="lt-cf">Carry forward (days)</Label>
                            <Input id="lt-cf" type="number" min={0} max={366} step={0.5} value={f.carryForwardDays} onChange={(e) => set("carryForwardDays", Number(e.target.value))} aria-describedby="lt-cf-hint" />
                            <p id="lt-cf-hint" className="text-xs text-muted-foreground">Unused days kept for next year; 0 = none</p>
                        </div>
                    </div>
                )}
                <label className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium">Half days allowed</span>
                    <Switch checked={f.allowHalfDay} onCheckedChange={(v) => set("allowHalfDay", v)} aria-label="Half days allowed" />
                </label>
                <label className="flex items-center justify-between gap-3 text-sm">
                    <span><span className="font-medium">Active</span><span className="block text-muted-foreground">Switched off types can&apos;t be asked for; past requests keep them.</span></span>
                    <Switch checked={f.isActive} onCheckedChange={(v) => set("isActive", v)} aria-label="Active" />
                </label>
            </fieldset>
            {canEdit && (
                <div className="flex flex-wrap justify-between gap-2">
                    {type && type.used === 0 ? (
                        <Button type="button" variant="outline" className="text-destructive" onClick={remove} disabled={pending}><Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Delete</Button>
                    ) : <span />}
                    <Button type="submit" disabled={pending}>{type ? "Save" : "Add leave type"}</Button>
                </div>
            )}
        </form>
    )
}
