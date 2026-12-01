"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Plus, X } from "lucide-react"
import { toast } from "sonner"
import { saveExitQuestions } from "@/app/actions/hr/exits"
import { unwrap } from "@/lib/action-result"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/** The business's own exit interview questions (asked by HR; answers only HR sees) */
export function ExitQuestionsForm({ initial }: { initial: string[] }) {
    const [rows, setRows] = useState<string[]>(initial.length ? initial : [""])
    const router = useRouter()
    const [pending, start] = useTransition()
    const { trackProps } = useUnsavedChanges(rows)
    const save = () => start(async () => {
        try {
            unwrap(await saveExitQuestions(rows))
            toast.success("Questions saved")
            router.push("/hr/settings") // leaves the form, so no "unsaved changes" warning follows
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "The questions couldn't be saved")
        }
    })
    return (
        <form {...trackProps} className="space-y-3 rounded-lg border bg-card p-4" onSubmit={(e) => { e.preventDefault(); save() }}>
            <p className="text-sm text-muted-foreground">HR asks these when someone leaves and records the answers on their page. Only people with Full HR access see the answers.</p>
            {rows.map((q, i) => (
                <div key={i} className="flex items-end gap-2">
                    <div className="grid flex-1 gap-1">
                        <Label htmlFor={`q-${i}`} className="text-xs">Question {i + 1}</Label>
                        <Input id={`q-${i}`} value={q} maxLength={300} onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? e.target.value : x)))} placeholder="Write the question" />
                    </div>
                    <Button type="button" size="icon" variant="ghost" className="h-9 w-9" onClick={() => setRows((r) => (r.length === 1 ? [""] : r.filter((_, j) => j !== i)))} aria-label={`Remove question ${i + 1}`}><X className="h-4 w-4" /></Button>
                </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <Button type="button" size="sm" variant="outline" disabled={rows.length >= 20} onClick={() => setRows((r) => [...r, ""])}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add question</Button>
                <Button type="submit" disabled={pending}>{pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />} Save questions</Button>
            </div>
        </form>
    )
}
