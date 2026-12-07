import { businessToday } from "@/lib/attendance"
import { getTenantId } from "@/lib/get-tenant-id"
import { getTaxSummary } from "@/app/actions/finance/tax-summary"
import { TaxSummaryClient } from "./tax-summary-client"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Tax summary | Genesoft ERP",
}

/** This month in the business's calendar (not the server's) */
function monthRange(today: string) {
    const [y, m] = today.split("-").map(Number)
    return { from: `${today.slice(0, 7)}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }
}

export default async function TaxSummaryPage() {
    const { today } = await businessToday(await getTenantId("finance"))
    const range = monthRange(today)
    const initial = await getTaxSummary(range)
    return <TaxSummaryClient initial={initial} today={today} />
}
