"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import { saveLeaveYearSetting, type LeaveYearMode } from "@/app/actions/hr/leave-balances"
import { Button } from "@/components/ui/button"
import { unwrap } from "@/lib/action-result"
import { errorMessage } from "@/lib/utils"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

export function LeaveYearForm({ mode, fiscalYearStart, policies, canEdit }: { mode: LeaveYearMode; fiscalYearStart: number; policies: boolean; canEdit: boolean }) {
    const [value, setValue] = useState(mode)
    const [pending, start] = useTransition()
    const options: { v: LeaveYearMode; title: string; text: string }[] = [
        { v: "CALENDAR", title: "Calendar year", text: "January to December" },
        { v: "FINANCIAL", title: "Financial year", text: `${MONTHS[fiscalYearStart - 1]} to ${MONTHS[(fiscalYearStart + 10) % 12]} (your business's financial year)` },
    ]
    return (
        <form
            className="mx-auto max-w-2xl space-y-4"
            onSubmit={(e) => {
                e.preventDefault()
                start(async () => {
                    try {
                        unwrap(await saveLeaveYearSetting(value))
                        toast.success("Leave year saved")
                    } catch (err) {
                        toast.error(errorMessage(err))
                    }
                })
            }}
        >
            <div className="flex items-center gap-2">
                <Button asChild variant="ghost" size="icon" aria-label="Back to HR settings">
                    <Link href="/hr/settings"><ArrowLeft className="h-4 w-4" /></Link>
                </Button>
                <h1 className="text-xl font-semibold">Leave year</h1>
            </div>
            <fieldset disabled={!canEdit || !policies || pending} className="space-y-3 rounded-lg border bg-card p-4">
                <legend className="sr-only">When the leave year starts</legend>
                {!policies && <p className="text-sm text-muted-foreground">The leave year comes with leave policies, which aren&apos;t in your plan.</p>}
                {policies && !canEdit && <p className="text-sm text-muted-foreground">Only managers can change the leave year.</p>}
                <p className="text-sm text-muted-foreground">Allowances are given again and unused days carried forward when a new leave year starts. Changing it moves which year past leave counts in.</p>
                {options.map((o) => (
                    <label key={o.v} className="flex cursor-pointer items-start gap-3 rounded-md border p-3 has-[:checked]:border-primary">
                        <input type="radio" name="leave-year" value={o.v} checked={value === o.v} onChange={() => setValue(o.v)} className="mt-1 h-4 w-4 accent-primary" />
                        <span><span className="block text-sm font-medium">{o.title}</span><span className="block text-sm text-muted-foreground">{o.text}</span></span>
                    </label>
                ))}
            </fieldset>
            {canEdit && policies && <div className="flex justify-end"><Button type="submit" disabled={pending || value === mode}>Save</Button></div>}
        </form>
    )
}
