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
        group: "Accounts",
        reports: [
            { title: "Profit and loss, by month, cash flow", description: "Income and costs for a period, month by month, and money in and out.", href: "/finance/reports", module: "finance", min: "VIEW" },
            { title: "Balance sheet, trial balance, account ledger", description: "From the posted journals, as of a date.", href: "/finance/ledger", module: "finance", min: "VIEW" },
            { title: "Tax summary", description: "Tax charged on sales and paid on purchases for a period.", href: "/finance/tax-summary", module: "finance", min: "VIEW" },
        ],
    },
]
