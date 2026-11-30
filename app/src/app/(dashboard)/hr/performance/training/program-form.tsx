"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import { saveProgram, type ProgramInput } from "@/app/actions/hr/performance"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"
import { CATEGORY_LABEL, MODE_LABEL, PROGRAM_LABEL } from "../labels"

type P = { id: string; title: string; category: string; mode: string; status: string; trainer: string | null; description: string | null; durationHours: number | null; startDate: string | null; endDate: string | null; seats: number }

export function ProgramForm({ program, canEdit }: { program: P | null; canEdit: boolean }) {
    const router = useRouter()
    const [pending, start] = useTransition()
    const [f, setF] = useState({
        title: program?.title ?? "", category: program?.category ?? "TECHNICAL", mode: program?.mode ?? "ONLINE", status: program?.status ?? "UPCOMING",
        trainer: program?.trainer ?? "", description: program?.description ?? "", durationHours: program?.durationHours?.toString() ?? "",
        startDate: program?.startDate ?? "", endDate: program?.endDate ?? "", seats: program?.seats?.toString() ?? "",
    })
    const pick = (id: string, label: string, value: string, labels: Record<string, string>, key: "category" | "mode" | "status") => (
        <div className="space-y-1">
            <Label htmlFor={id}>{label}</Label>
            <Select value={value} onValueChange={(v) => setF({ ...f, [key]: v })}>
                <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(labels).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
        </div>
    )
    return (
        <form className="mx-auto max-w-2xl space-y-4" onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
                try {
                    const { id } = unwrap(await saveProgram({ id: program?.id, ...f, durationHours: f.durationHours === "" ? null : Number(f.durationHours), seats: Number(f.seats) } as ProgramInput))
                    toast.success(program ? "Programme saved" : "Programme added. Enrol people next.")
                    router.push(`/hr/performance/training/${id}`)
                    router.refresh()
                } catch (err) {
                    toast.error(errorMessage(err))
                }
            })
        }}>
            {!program && (
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to training"><Link href="/hr/performance/training"><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <h1 className="text-xl font-semibold">New training programme</h1>
                </div>
            )}
            <fieldset disabled={!canEdit || pending} className="space-y-4 rounded-lg border bg-card p-4">
                {!canEdit && <p className="text-sm text-muted-foreground">Only managers can change training programmes.</p>}
                <div className="space-y-1"><Label htmlFor="tp-title">Title</Label><Input id="tp-title" required maxLength={150} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Name of the programme" /></div>
                <div className="grid gap-4 sm:grid-cols-3">
                    {pick("tp-cat", "Category", f.category, CATEGORY_LABEL, "category")}
                    {pick("tp-mode", "Mode", f.mode, MODE_LABEL, "mode")}
                    {pick("tp-status", "Status", f.status, PROGRAM_LABEL, "status")}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1"><Label htmlFor="tp-trainer">Trainer</Label><Input id="tp-trainer" maxLength={100} value={f.trainer} onChange={(e) => setF({ ...f, trainer: e.target.value })} placeholder="Who runs it (optional)" /></div>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1"><Label htmlFor="tp-hours">Hours</Label><Input id="tp-hours" type="number" min={0.5} step={0.5} value={f.durationHours} onChange={(e) => setF({ ...f, durationHours: e.target.value })} /></div>
                        <div className="space-y-1"><Label htmlFor="tp-seats">Seats</Label><Input id="tp-seats" type="number" required min={1} step={1} value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} /></div>
                    </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1"><Label htmlFor="tp-start">Starts</Label><Input id="tp-start" type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></div>
                    <div className="space-y-1"><Label htmlFor="tp-end">Ends</Label><Input id="tp-end" type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></div>
                </div>
                <div className="space-y-1"><Label htmlFor="tp-desc">What it covers</Label><Textarea id="tp-desc" rows={3} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Optional" /></div>
            </fieldset>
            {canEdit && <div className="flex justify-end"><Button type="submit" disabled={pending}>{program ? "Save" : "Add programme"}</Button></div>}
        </form>
    )
}
