import { redirect } from "next/navigation"

export const metadata = { title: "Finance | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default function FinanceIndexPage() {
    redirect("/finance/accounts")
}
