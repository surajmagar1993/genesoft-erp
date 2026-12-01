import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"

/** A GET form, so the chosen period and options live in the link (shareable, back button works) */
export function ReportFilters({ children }: { children: ReactNode }) {
    return (
        <form method="get" className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3">
            {children}
            <Button type="submit" size="sm">Apply</Button>
        </form>
    )
}

const field = "h-9 rounded-md border bg-background px-2 text-sm"

export function DateFilter({ name, label, value }: { name: string; label: string; value: string }) {
    return (
        <label className="flex flex-col gap-1 text-xs font-medium">
            {label}
            <input type="date" name={name} defaultValue={value} required className={field} />
        </label>
    )
}

export function SelectFilter({ name, label, value, options }: { name: string; label: string; value: string; options: { value: string; label: string }[] }) {
    return (
        <label className="flex flex-col gap-1 text-xs font-medium">
            {label}
            <select name={name} defaultValue={value} className={field}>
                {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
        </label>
    )
}
