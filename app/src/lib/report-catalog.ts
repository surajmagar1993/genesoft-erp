import type { AccessLevel, ModuleKey } from "@/lib/access"

/**
 * Every report, grouped as on the Reports home (`/reports/all`). Each lives under its module's path, so
 * module access guards it; `min` is the access it needs (HR reports: Full HR, owner decision 2026-12-01).
 * A report is listed once it is built.
 */
export interface ReportEntry {
    title: string
    description: string
    href: string
    module: ModuleKey
    min: AccessLevel
}

export const REPORT_GROUPS: { group: string; reports: ReportEntry[] }[] = [
    {
        group: "Sales",
        reports: [
            { title: "Sales by customer", description: "Invoiced sales, returns and net sales per customer for a period.", href: "/sales/reports/sales?by=customer", module: "sales", min: "VIEW" },
            { title: "Sales by item", description: "Quantity and amount sold and returned per item.", href: "/sales/reports/sales?by=item", module: "sales", min: "VIEW" },
            { title: "Sales by salesperson", description: "Sales credited to each team member, less returns.", href: "/sales/reports/sales?by=salesperson", module: "sales", min: "VIEW" },
        ],
    },
    {
        group: "Receivables",
        reports: [
            { title: "Receivables ageing", description: "What each customer owes, by days past the due date (15- or 30-day steps), as of a day.", href: "/finance/reports/receivables-ageing", module: "finance", min: "VIEW" },
            { title: "Receivables ageing: each invoice", description: "Every unpaid invoice with its days overdue.", href: "/finance/reports/receivables-ageing?view=details", module: "finance", min: "VIEW" },
            { title: "Customer balances", description: "Invoiced, received, credit notes and balance due per customer for a period.", href: "/finance/reports/customer-balances", module: "finance", min: "VIEW" },
        ],
    },
    {
        group: "Payables",
        reports: [
            { title: "Payables ageing", description: "What you owe each supplier, by days past the due date (15- or 30-day steps), as of a day.", href: "/finance/reports/payables-ageing", module: "finance", min: "VIEW" },
            { title: "Payables ageing: each bill", description: "Every unpaid bill with its days overdue.", href: "/finance/reports/payables-ageing?view=details", module: "finance", min: "VIEW" },
            { title: "Vendor balances", description: "Billed, paid and balance due per supplier for a period.", href: "/finance/reports/vendor-balances", module: "finance", min: "VIEW" },
        ],
    },
    {
        group: "Accounts",
        reports: [
            { title: "Profit and loss, by month, cash flow", description: "Income and costs for a period, month by month, and money in and out.", href: "/finance/reports", module: "finance", min: "VIEW" },
            { title: "Balance sheet, trial balance, account ledger", description: "From the posted journals, as of a date.", href: "/finance/ledger", module: "finance", min: "VIEW" },
            { title: "Day book", description: "Every posted journal line for a day or a period, with debits and credits.", href: "/finance/reports/day-book", module: "finance", min: "VIEW" },
            { title: "Expenses by category", description: "Approved and paid expenses per category for a period, before tax, tax and total.", href: "/finance/reports/expenses-by-category", module: "finance", min: "VIEW" },
            { title: "Tax summary", description: "Tax charged on sales and paid on purchases for a period.", href: "/finance/tax-summary", module: "finance", min: "VIEW" },
        ],
    },
]
