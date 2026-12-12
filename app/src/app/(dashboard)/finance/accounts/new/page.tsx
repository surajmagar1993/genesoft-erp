import { getAccounts } from "@/app/actions/finance/accounts"
import NewAccountForm from "./NewAccountForm"

export const metadata = { title: "New account | Genesoft ERP" }

export const dynamic = "force-dynamic"

export default async function NewAccountPage() {
  const { data: accounts } = await getAccounts()
  return <NewAccountForm parentAccounts={accounts} />
}
