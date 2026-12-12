import { getPayments } from "@/app/actions/finance/payments"
import PaymentsClient from "./payments-client"

export const metadata = { title: "Payments | Genesoft ERP" }

export default async function PaymentsPage() {
    const { data: payments, total } = await getPayments()

    return <PaymentsClient initialPayments={payments} total={total} />
}
