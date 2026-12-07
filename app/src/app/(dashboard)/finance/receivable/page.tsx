import { getReceivablesOverview } from "@/app/actions/finance/receivable"
import ReceivableClient from "./ReceivableClient"

export const metadata = {
  title: "Accounts receivable | Genesoft ERP",
  description: "Manage customer aging and outstanding balances.",
}

export default async function ReceivablePage() {
  const { summary, debtors } = await getReceivablesOverview()

  return <ReceivableClient summary={summary} debtors={debtors} />
}
