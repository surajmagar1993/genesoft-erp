import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { getDeliveryNote } from "@/app/actions/rental-invoices"
import { Button } from "@/components/ui/button"
import { PrintButton } from "@/components/reports/print-button"

export const dynamic = "force-dynamic"
export const metadata = { title: "Delivery note | Genesoft ERP" }

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" })

/** The units a rental invoice sends out, by serial, for the customer to sign on delivery; Print saves it as PDF */
export default async function DeliveryNotePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const res = await getDeliveryNote(id)
    if (!res.success || !res.data) notFound()
    const n = res.data
    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div data-print-hide className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button asChild variant="ghost" size="icon" aria-label="Back to the rental invoice"><Link href={`/sales/rental/invoices/${id}`}><ArrowLeft className="h-4 w-4" /></Link></Button>
                    <h1 className="text-xl font-semibold">Delivery note <span className="font-normal text-muted-foreground">· {n.invoiceNumber}</span></h1>
                </div>
                <PrintButton />
            </div>
            <article data-report className="space-y-6 rounded-lg border bg-white p-8 text-sm text-black shadow-sm print:border-0 print:p-0 print:shadow-none sm:p-12">
                <header className="flex items-start justify-between gap-6 border-b border-gray-300 pb-4">
                    <div>
                        <p className="text-lg font-semibold">{n.business.name}</p>
                        {n.business.lines.map((line) => <p key={line} className="text-xs text-gray-700">{line}</p>)}
                        {n.business.contact && <p className="text-xs text-gray-700">{n.business.contact}</p>}
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element -- the business's own logo from our storage */}
                    {n.business.logo && <img src={n.business.logo} alt={`${n.business.name} logo`} className="max-h-16 max-w-40 object-contain" />}
                </header>
                <div className="flex flex-wrap justify-between gap-6">
                    <div>
                        <p className="text-xs text-gray-600">Deliver to</p>
                        <p className="font-semibold">{n.customer.name}</p>
                        {n.customer.lines.map((line) => <p key={line} className="text-xs text-gray-700">{line}</p>)}
                    </div>
                    <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-xs">
                        <dt className="text-gray-600">Rental invoice</dt><dd className="font-mono">{n.invoiceNumber}</dd>
                        <dt className="text-gray-600">Rental period</dt><dd className="tabular-nums">{day(n.from)} – {day(n.to)}</dd>
                        <dt className="text-gray-600">Units</dt><dd className="tabular-nums">{n.units.length}</dd>
                    </dl>
                </div>
                <table className="w-full border-collapse text-xs">
                    <thead>
                        <tr className="border-b border-gray-400 text-left">
                            <th scope="col" className="w-10 py-1.5 pr-2 font-medium tabular-nums">#</th>
                            <th scope="col" className="py-1.5 pr-2 font-medium">Item</th>
                            <th scope="col" className="py-1.5 pr-2 font-medium">Serial number</th>
                            <th scope="col" className="py-1.5 font-medium">Unit code</th>
                        </tr>
                    </thead>
                    <tbody>
                        {n.units.map((u, i) => (
                            <tr key={u.assetCode} className="break-inside-avoid border-b border-gray-200">
                                <td className="py-1.5 pr-2 tabular-nums text-gray-600">{i + 1}</td>
                                <td className="py-1.5 pr-2">{u.name}</td>
                                <td className="py-1.5 pr-2">{u.serialNumber ?? "—"}</td>
                                <td className="py-1.5 text-gray-700">{u.assetCode}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p className="text-xs text-gray-700">Received the units above in good working order.</p>
                <div className="grid break-inside-avoid grid-cols-2 gap-12 pt-10 text-xs">
                    <div className="border-t border-gray-400 pt-1.5">Received by (name, signature and date)</div>
                    <div className="border-t border-gray-400 pt-1.5">For {n.business.name}</div>
                </div>
            </article>
        </div>
    )
}
