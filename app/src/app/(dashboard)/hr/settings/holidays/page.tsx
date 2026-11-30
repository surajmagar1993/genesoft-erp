import Link from "next/link"
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react"
import { getHolidays } from "@/app/actions/hr/holidays"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDocDate } from "../../../sales/invoices/invoice-status"
import { canManageHR } from "../leave-types/can-manage"
import { AddHolidayForm, DeleteHolidayButton, ImportHolidaysButton } from "./holiday-forms"

export const dynamic = "force-dynamic"
export const metadata = { title: "Holidays | Genesoft ERP" }

/** One year's holidays (?year=); managers add, import and remove them */
export default async function HolidaysPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
    const { year } = await searchParams
    const [data, canEdit] = await Promise.all([getHolidays(Number(year) || new Date().getUTCFullYear()), canManageHR()])
    const edit = canEdit && data.policies
    const weekday = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to HR settings">
                        <Link href="/hr/settings"><ArrowLeft className="h-4 w-4" /></Link>
                    </Button>
                    <h1 className="text-xl font-semibold">Holidays</h1>
                </div>
                <nav aria-label="Year" className="flex items-center gap-1 text-sm">
                    <Link href={`/hr/settings/holidays?year=${data.year - 1}`} className="rounded-md p-1.5 hover:bg-muted" aria-label={`Holidays ${data.year - 1}`}><ChevronLeft className="h-4 w-4" /></Link>
                    <span className="min-w-12 text-center font-medium tabular-nums">{data.year}</span>
                    <Link href={`/hr/settings/holidays?year=${data.year + 1}`} className="rounded-md p-1.5 hover:bg-muted" aria-label={`Holidays ${data.year + 1}`}><ChevronRight className="h-4 w-4" /></Link>
                </nav>
            </div>
            {!data.policies && <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Holidays come with leave policies, which aren&apos;t in your plan.</p>}
            {edit && (
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <AddHolidayForm year={data.year} />
                    <ImportHolidaysButton />
                </div>
            )}
            {data.holidays.length === 0 ? (
                <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No holidays for {data.year} yet.</p>
            ) : (
                <div className="rounded-lg border bg-card">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Date</TableHead>
                                <TableHead>Holiday</TableHead>
                                <TableHead>Kind</TableHead>
                                {edit && <TableHead><span className="sr-only">Remove</span></TableHead>}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.holidays.map((h) => (
                                <TableRow key={h.id}>
                                    <TableCell className="tabular-nums">{weekday(h.date)} {formatDocDate(h.date)}</TableCell>
                                    <TableCell className="font-medium">{h.name}</TableCell>
                                    <TableCell className={h.isOptional ? "text-muted-foreground" : ""}>{h.isOptional ? "Optional (a working day)" : "Holiday"}</TableCell>
                                    {edit && <TableCell className="text-right"><DeleteHolidayButton id={h.id} name={h.name} /></TableCell>}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </div>
    )
}
