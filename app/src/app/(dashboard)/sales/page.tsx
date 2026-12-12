import { redirect } from "next/navigation"

export const metadata = { title: "Sales | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default function SalesIndexPage() {
    redirect("/sales/invoices")
}
