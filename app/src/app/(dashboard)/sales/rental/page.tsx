import { getRentalOverview } from "@/app/actions/rental"
import { RentalClient } from "./rental-client"

export const dynamic = "force-dynamic"

export const metadata = {
    title: "Rentals | Genesoft ERP",
    description: "The units you rent out, their status and where they are.",
}

export default async function RentalPage() {
    const overviewData = await getRentalOverview()

    return <RentalClient initialData={overviewData} />
}
