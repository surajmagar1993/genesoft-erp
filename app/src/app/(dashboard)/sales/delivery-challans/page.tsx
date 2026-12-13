import { getDeliveryChallansOverview } from "@/app/actions/sales/delivery-challan"
import { DeliveryChallansClient } from "./delivery-challans-client"
import { redirect } from "next/navigation"
import { getTenantId } from "@/lib/get-tenant-id"
import { getTenantTaxContext } from "@/lib/tenant-tax"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Delivery Challans | Genesoft ERP",
    description: "Rule 55 statutory Delivery Challans management, dispatch tracking, and invoice conversion.",
}

export default async function DeliveryChallansPage() {
    // Delivery challans (GST Rule 55) are an Indian document: other countries don't have this page (owner decision 2026-12-13)
    if ((await getTenantTaxContext(await getTenantId("sales"))).regime.mode !== "IN_GST") redirect("/sales/invoices")
    const data = await getDeliveryChallansOverview()

    return <DeliveryChallansClient initialData={data} />
}
