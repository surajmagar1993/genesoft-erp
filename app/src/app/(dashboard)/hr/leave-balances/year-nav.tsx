import Link from "next/link"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { leaveYearLabel } from "@/lib/leave-days"

/** Previous / next leave year links (the last ten years up to next year) */
export function YearNav({ base, year, startMonth, currentYear }: { base: string; year: number; startMonth: number; currentYear: number }) {
    const link = (y: number) => `${base}?year=${y}`
    return (
        <nav aria-label="Leave year" className="flex items-center gap-1 text-sm">
            {year > currentYear - 10 ? (
                <Link href={link(year - 1)} className="rounded-md p-1.5 hover:bg-muted" aria-label={`Leave year ${leaveYearLabel(year - 1, startMonth)}`}><ChevronLeft className="h-4 w-4" /></Link>
            ) : <span className="w-7" />}
            <span className="min-w-20 text-center font-medium tabular-nums">{leaveYearLabel(year, startMonth)}{year === currentYear ? " (this year)" : ""}</span>
            {year <= currentYear ? (
                <Link href={link(year + 1)} className="rounded-md p-1.5 hover:bg-muted" aria-label={`Leave year ${leaveYearLabel(year + 1, startMonth)}`}><ChevronRight className="h-4 w-4" /></Link>
            ) : <span className="w-7" />}
        </nav>
    )
}
