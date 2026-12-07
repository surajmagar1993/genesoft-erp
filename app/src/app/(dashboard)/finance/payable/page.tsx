import { getPayablesOverview } from "@/app/actions/finance/payable"
import PayableClient from "./PayableClient"

export const metadata = {
  title: "Accounts payable | Genesoft ERP",
  description: "Manage vendor aging and outstanding payables.",
}

export default async function PayablePage() {
  const { summary, creditors } = await getPayablesOverview()

  return <PayableClient summary={summary} creditors={creditors} />
}
