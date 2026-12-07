import { getBulkUnitItems } from "@/app/actions/rental"
import { unwrap } from "@/lib/action-result"
import { BulkUnitsForm } from "./bulk-units-form"

export const dynamic = "force-dynamic"
export const metadata = { title: "Add units in bulk | Genesoft ERP" }

export default async function BulkUnitsPage() {
    const items = unwrap(await getBulkUnitItems())
    return <BulkUnitsForm items={items} />
}
