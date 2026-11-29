"use client"

import type { Contact } from "@/app/actions/crm/contacts"
import { DocumentListPane, type DocRow } from "@/components/documents/document-list-pane"
import { formatMoney } from "../../sales/invoices/invoice-status"
import { CUSTOMER_VIEWS } from "./customer-list-data"
import { CustomerImportExport } from "./customer-import-export"

interface Props {
    customers: Contact[]
    total: number
    page: number
    pageSize: number
    selectedId?: string
    /** The business's currency, which balances are kept in */
    currency?: string
    /** False for a member without Sales or Finance access: no balances */
    showBalance?: boolean
}

/** The customer list down the left side: what each customer owes, at a glance */
export function CustomerListPane({ customers, total, page, pageSize, selectedId, currency, showBalance = true }: Props) {
    const rows: DocRow[] = customers.map((c) => {
        const balance = showBalance ? Number(c.balance || 0) : 0
        const isCompany = c.type === "COMPANY"
        return {
            id: c.id,
            title: c.display_name,
            amount: showBalance ? formatMoney(Math.abs(balance), currency || c.currency_code) : "",
            subtitle: [c.company_name && c.company_name !== c.display_name ? c.company_name : "", c.email || c.phone || ""].filter(Boolean).join(" · ") || (isCompany ? "Business" : "Individual"),
            status: balance > 0 ? { label: "Owes you", tone: "warning" } : balance < 0 ? { label: "In credit", tone: "success" } : { label: isCompany ? "Business" : "Individual", tone: "muted" },
            csv: {
                Name: c.display_name,
                Type: isCompany ? "Business" : "Individual",
                Company: c.company_name || "",
                Email: c.email || "",
                Phone: c.phone || "",
                "Tax ID": c.gstin || c.vat_number_ksa || c.trn || c.tax_number || "",
                "Customer currency": c.currency_code,
                ...(showBalance ? { [`Balance (${currency || c.currency_code})`]: balance } : {}),
            },
        }
    })

    return (
        <DocumentListPane
            title="Customers"
            itemLabel="Customer"
            basePath="/crm/contacts"
            rows={rows}
            total={total}
            page={page}
            pageSize={pageSize}
            selectedId={selectedId}
            views={showBalance ? [...CUSTOMER_VIEWS] : CUSTOMER_VIEWS.filter((v) => v.key !== "owing" && v.key !== "credit")}
            searchLabel="Search customers"
            searchPlaceholder="Search name, email, phone or company"
            newHref="/crm/contacts/new"
            headerActions={<CustomerImportExport />}
            csvName="customers"
            viewReplaces={["type"]}
        />
    )
}
