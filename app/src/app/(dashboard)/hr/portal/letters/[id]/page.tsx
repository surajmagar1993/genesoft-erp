import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { getLetter } from "@/app/actions/hr/letters"
import { Button } from "@/components/ui/button"
import { LetterBody } from "@/components/hr/letter-body"
import { PrintButton } from "@/components/reports/print-button"
import { canManageHR } from "../../../settings/leave-types/can-manage"

export const dynamic = "force-dynamic"
export const metadata = { title: "Letter | Genesoft ERP" }

/** An issued letter on the business's letterhead; Print saves it as PDF. HR (any employee's) or the employee (their own). */
export default async function LetterPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const [res, manager] = await Promise.all([getLetter(id), canManageHR()])
    if (!res.success) notFound()
    const l = res.data
    const back = manager ? `/hr/employees/${l.employeeId}` : "/hr/portal"
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div data-print-hide className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back"><Link href={back}><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <h1 className="text-xl font-semibold">{l.title} <span className="font-normal text-muted-foreground">· {l.employeeName}</span></h1>
                </div>
                <PrintButton />
            </div>
            <article data-report className="rounded-lg border bg-white p-8 text-black shadow-sm print:border-0 print:p-0 print:shadow-none sm:p-12">
                <header className="mb-8 flex items-start justify-between gap-6 border-b border-gray-300 pb-4">
                    <div>
                        <p className="text-lg font-semibold">{l.letterhead.name}</p>
                        {l.letterhead.lines.map((line) => <p key={line} className="text-xs text-gray-700">{line}</p>)}
                        {l.letterhead.contact && <p className="text-xs text-gray-700">{l.letterhead.contact}</p>}
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element -- the business's own logo from our storage */}
                    {l.letterhead.logo && <img src={l.letterhead.logo} alt={`${l.letterhead.name} logo`} className="max-h-16 max-w-40 object-contain" />}
                </header>
                <LetterBody text={l.body} />
            </article>
        </div>
    )
}
