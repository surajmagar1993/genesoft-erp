import { notFound } from "next/navigation"
import { isUuid } from "@/lib/utils"
import { getContactById } from "@/app/actions/crm/contacts"
import { getCustomerLedger, getCustomerTransactions } from "@/app/actions/crm/ledger"
import { getTasks } from "@/app/actions/crm/tasks"
import { getCommunicationLogs } from "@/app/actions/crm/communications"
import { getPortalStatus } from "@/app/actions/crm/portal-actions"
import { DocumentWorkspace } from "@/components/documents/document-workspace"
import type { ListParams } from "../../../sales/invoices/invoice-list-data"
import { CustomerListPane } from "../customer-list-pane"
import { loadCustomerList } from "../customer-list-data"
import CustomerDetailsClient from "./customer-details-client"

export const metadata = { title: "Customer | Genesoft ERP" }

export const dynamic = "force-dynamic"

interface Props {
    params: Promise<{ id: string }>
    searchParams: Promise<ListParams>
}

/** One customer, opened beside the customer list: overview, transactions, statement and activity */
export default async function CustomerDetailPage({ params, searchParams }: Props) {
    const { id } = await params
    if (!isUuid(id)) notFound()
    const [contact, ledger, transactions, tasks, logs, portal, list] = await Promise.all([
        getContactById(id),
        getCustomerLedger(id),
        getCustomerTransactions(id),
        getTasks(1, 50, { contact_id: id }),
        getCommunicationLogs(1, 50, { contact_id: id }),
        getPortalStatus(id),
        loadCustomerList(await searchParams),
    ])
    if (!contact) notFound()
    return (
        <DocumentWorkspace listLabel="Customer list" hasSelection list={<CustomerListPane {...list} selectedId={id} />}>
            <CustomerDetailsClient
                key={id}
                contact={contact}
                ledger={ledger}
                transactions={transactions}
                initialTasks={tasks.data}
                initialLogs={logs.data}
                portal={portal}
                listQuery={list.query}
            />
        </DocumentWorkspace>
    )
}
