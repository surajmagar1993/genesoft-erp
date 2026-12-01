import { unstable_rethrow } from "next/navigation"
import { getVendorCreditLookups } from "@/app/actions/finance/vendor-credits"
import { getInvoiceTaxRegime } from "@/app/actions/sales/tax"
import { getTenantManagerId } from "@/lib/get-tenant-id"
import { businessToday } from "@/lib/attendance"
import { unwrap } from "@/lib/action-result"
import { NewVendorCreditForm } from "./new-vendor-credit-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "New Vendor Credit | Genesoft ERP" }

/** Record a supplier's credit note (?billId= picks the bill in advance); Finance FULL, as on the server */
export default async function NewVendorCreditPage({ searchParams }: { searchParams: Promise<{ billId?: string }> }) {
    const { billId } = await searchParams
    let tenantId: string
    try {
        tenantId = await getTenantManagerId("finance")
    } catch (error) {
        unstable_rethrow(error)
        return <p className="mx-auto max-w-xl rounded-lg border bg-card p-6 text-sm">{error instanceof Error && error.message ? error.message : "You can't record vendor credits."} It needs Full access to Finance.</p>
    }
    const [lookups, regime, { today }] = await Promise.all([getVendorCreditLookups(billId), getInvoiceTaxRegime(), businessToday(tenantId)])
    return <NewVendorCreditForm lookups={unwrap(lookups)} regime={regime} today={today} />
}
