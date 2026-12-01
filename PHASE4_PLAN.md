# Phase 4 plan: Reports (from ZOHO_COMPARISON.md)

> **Written:** 2026-12-01 | **Status:** All steps (0–6) done 2026-12-01 (migrations 17–18) | Comparison: `ZOHO_COMPARISON.md` Part 3 (Phase 4) | Phases 1–3: `PHASE1_PLAN.md`, `PHASE2_PLAN.md`, `PHASE3_PLAN.md` (done)

## Owner decisions (2026-12-01)
- **Ageing:** by days past the due date; each business picks 15-day steps (Current, 1–15, 16–30, 31–45, over 45) or 30-day steps (Current, 1–30, 31–60, 61–90, over 90) on the report, kept in the link.
- **Export:** every report downloads as CSV and has a print-friendly page (the browser saves it as PDF). No separate PDF renderer.
- **HR reports:** managers with Full HR access and admins only (the people who approve leave and run payroll). No salaries in them.
- **Scheduled emails:** later, not in Phase 4.

## Goal
One Reports area that answers the questions a small business asks every week — who owes us and how late, what we owe, what sold and who sold it, what we spent, what happened today in the books — and, for HR, how many people, who joined and left, leave balances, the attendance register and late check-ins. Every figure comes from the same saved documents and journals the rest of the app uses, in the business's currency.

## Rules that apply throughout
- Read-only: reports never change data. Tenant-scoped queries only; module access per report (Sales reports: Sales VIEW; receivables/payables/accounts: Finance VIEW; HR: Full HR or admin).
- Money from saved documents and POSTED journal lines, converted to the business currency at each document's locked rate (`toBaseRate`), never recomputed tax; payments and credit notes reduce balances exactly as the customer/vendor statements do. A report total must equal the matching existing figure (e.g. AR ageing total = Receivables total, sales by customer = Tax Summary taxable sales for the period); integration tests check these agreements.
- Dates are calendar days in the business's zone; periods by invoice/bill date unless stated; "as of" date for ageing and balances.
- Filters, period and grouping live in the URL; large reports page through `ListPager`; CSV of the whole report, not just the page.
- No invented data: empty periods say so; nothing estimated.

## Steps (each one is its own commit, checked in the browser, pushed with the owner's OK)

### Step 0: Audit and report shell ✅ done 2026-12-01
> Audit: Finance → Reports (P&L, by month, cash flow), General Ledger page (balance sheet, trial balance, account ledger; tabs not linkable), Tax Summary are kept and linked from the Reports home. Receivables/Payables pages (`getReceivableSummary` / `getPayableSummary`) are wrong and get replaced in Steps 1–2: drafts and proformas counted as owed, currencies added together unconverted (currency from the first invoice, INR fallback), "Current" bucket covers up to 30 days overdue, `toFixed` rounding, server-time days. The Phase 1 "Payment due" strip (`getInvoiceDueSummary`) is the right model: issued invoices only, balance after payments, locked rate to the business currency, `roundMoney`. HR reports: data in `leaveBalancesFor`, `attendancePeriod`, `shiftMarks`, employees' joining/exit dates.
> Built: `src/lib/ageing.ts` (15/30-day steps, days past due on calendar days, tests), `src/lib/report-catalog.ts` (groups, module + access per report), `ReportShell` (`src/components/reports/report-shell.tsx`: title, GET-form filters so the period is in the link, table with totals, CSV of every row with formula-safe cells and a UTF-8 BOM for Excel, Print), print styles (no app frame, black on white even in dark mode), Reports home `/reports/all` (only reports the member can open; module-free like `/reports`), menu "All reports".
- Read Finance → Reports, Receivables, Payables, General Ledger, Tax Summary, HR data (employees, attendance, leave balances) and note what each report can reuse (notes here).
- Reports home (`/reports/all` or the Finance → Reports page reorganised): groups Sales, Receivables, Payables, Accounts, HR, each report one click away; a shared report layout (title, period/as-of picker, filters, table, totals row, CSV, Print).

### Step 1: Receivables ✅ done 2026-12-01
> Built: `openInvoicesAsOf` (`src/lib/report-receivables.ts`: issued tax invoices dated by the day, balance after payments dated by the day, locked rate to the business currency, unknown rates left out and counted) and `ageingByCustomer`; `customerBalances` (`src/lib/report-customer-balances.ts`). Pages `/finance/reports/receivables-ageing` (as of, 15/30-day steps, by customer or each invoice) and `/finance/reports/customer-balances` (period). The Receivables page (`getReceivableSummary`, `getTopDebtors`) now uses the same source (drafts/proformas no longer counted, one currency, business's today, 30-day steps with "Not due yet"). Integration test: payments after the day ignored, drafts/proformas/later invoices left out, buckets at the edges, ageing total = customer balances total, other tenant sees nothing, locked foreign rate.
- **AR ageing summary** (one row per customer, buckets by the chosen steps) and **AR ageing details** (each unpaid invoice with days overdue), as of a date.
- **Customer balances** (invoiced, received, credits, balance) for a period.

### Step 2: Payables ✅ done 2026-12-01
> Built: the receivables loader made generic (`openAsOf` → `openInvoicesAsOf` / `openBillsAsOf`, `party` = customer or vendor, `ageingByParty`); shared `AgeingReport` component for both ageing pages; `/finance/reports/payables-ageing` (as of, 15/30-day steps, by vendor or each bill) and `/finance/reports/vendor-balances` (billed, paid, balance due). The Payables page (`getPayablesOverview`, one read) had the same bugs as Receivables (drafts counted, currencies mixed) plus an invented "Coming due (next 7 days)" = half of everything not due; it now shows the real bills due today to 7 days ahead. Integration test: payments after the day ignored, drafts left out, AP ageing total = vendor balances total, other tenant sees nothing.
- **AP ageing summary and details** for bills; **vendor balances**.

### Due dates always saved (owner decision 2026-12-01, migration `17_invoice_due_date_required`)
> An invoice without a due date was "Due on receipt" on the printed invoice and in the ageing reports, but never overdue on the dashboard, the invoice list's Overdue view and the "Payment due" strip. Now `invoices.due_date` is required: migration 17 fills the 4 empty ones with the invoice date; the invoice form saves the invoice date when no due date is typed, and quote/order/challan/project invoices use `dueOnReceipt` (`payment-terms.ts`). Bills keep an optional due date (ageing treats none as due on the bill date).

### Step 3: Sales ✅ done 2026-12-01
> Built: `salesForPeriod` / `groupSales` (`src/lib/report-sales.ts`): issued tax invoices in the period (business's calendar days) before tax and after line and document discounts, credit notes as returns (by item from their lines; by salesperson through their invoice), business currency at locked rates; each document's lines share its amount so every grouping adds up to the same total; a document saved without lines (older data) goes under "Without item lines". One page `/sales/reports/sales?by=customer|item|salesperson` (Sales access). Integration test: discounts shared over items, drafts/proformas/later invoices left out, returns, groupings agree, totals = Tax Summary taxable sales and credit notes (for a business in one currency: the Tax Summary adds other currencies unconverted and uses server-time day bounds, a pre-existing gap to fix with it). Review fixes: free-text returns named like invoice lines, credit notes on cancelled invoices left out, unlinked credit notes as "Returns without an invoice" by salesperson, period capped at 3 years, quantity and count totals.
- **Sales by customer**, **by item** (quantity and amount after discounts), **by salesperson** (Phase 3 Step 3), for a period; drafts, proformas and cancelled left out, credit notes shown as returns.

### Step 4: Accounts ✅ done 2026-12-01
> Built: `dayBook` and `expensesByCategory` (`src/lib/report-accounts.ts`); pages `/finance/reports/day-book` (posted journal lines for a day, default today, up to 92 days; debits = credits) and `/finance/reports/expenses-by-category` (approved and paid; an expense in another currency is converted at today's rate and said so, since expenses keep no locked rate). Found and fixed: creating or approving an expense with tax looked up the tax label on the main database client inside its transaction (waits for a second connection; in the one-connection test database it timed out); now read before the transaction. Integration test: invoice + expenses on a day, day book balanced, sources, expenses grouped, pending ones left out, other tenant empty.
- **Day book** (every posted journal for a day or period, with its document), **expenses by category**; links to the existing P&L, balance sheet, trial balance and Tax Summary from the Reports home.

### Step 5: HR reports — done 2026-12-01 (migration `18_employee_exit_date` applied)
> Owner decision: add a leaving date. `employees.exit_date` (last working day), asked for when someone is set to Resigned or Terminated (employee form + `exitDateFor` on the server: required on the change, not before the joining date, cleared when active again; people who left earlier show as "date not recorded" and aren't counted). Built: `src/lib/report-hr.ts` (headcount on a day by department/designation, joiners/leavers/month-end headcount for a year, leave balances via `leaveBalancesFor`, attendance register via the new batched `teamAttendance`, late check-ins) and five pages under `/hr/reports/` (Full HR via `getTenantManagerId("hr")`, no salaries). Integration test: the exit-date rule, headcount on past days, turnover, register marks, late check-ins, other tenant empty.
- **Headcount** (by department and designation, as of a date) and **joiners/leavers by month** (staff turnover).
- **Leave balances** (every employee × leave type, as `leaveBalancesFor`), **attendance register** (muster roll: employees × days of a month with P / A / L / H / W marks from `attendancePeriod`), **late check-ins** (from shift marks) for a period.

### Step 6: Check everything — done 2026-12-01
> tsc, lint, 221 unit + 232 integration tests; axe sweep of the 18 Phase 4 pages (all reports, ageing details, sales by customer/item, HR reports, settings) light/dark at four widths: 144 checks, 0 problems; Chrome as Fixo (HR reports, attendance register with days to come left blank).
- `tsc`, lint, unit + integration tests (report totals agree with existing figures, tenant isolation, access), axe sweep light/dark at 1366/1024/768/390, Chrome as Fixo, docs.
