import { redirect } from "next/navigation"

export const metadata = { title: "Payroll | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default function PayrollRedirectPage() {
    redirect("/hr?tab=payroll")
}
