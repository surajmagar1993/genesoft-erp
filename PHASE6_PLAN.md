# Phase 6 plan: Books controls and the rest (from ZOHO_COMPARISON.md)

> **Written:** 2026-12-02 | **Status:** Steps 1–4 done 2026-12-02 (migrations 25–27), Step 5 next | Comparison: `ZOHO_COMPARISON.md` Part 3 (Phase 6) | Phases 1–5: `PHASE1_PLAN.md` … `PHASE5_PLAN.md` (done)

## Owner decisions (2026-12-02)
- **Approvals (Step 4):** rules by amount, up to 3 levels; no rule = no approval; never your own (an admin who is the only approver can, with a note); a change to the amount, supplier or currency starts approval again.
- **In:** vendor credits; recurring bills and expenses; transaction locking; bank statement import and reconciliation; timesheets billed to clients; approval chains. **Out for now:** help desk, surveys, LMS, OKR, benefits.
- **Recurring bills/expenses:** the daily job creates a **draft** for someone to check (amounts vary); nothing reaches the books unchecked.
- **Transaction locking:** nothing dated on or before the lock date can be created, edited, deleted or voided; an **admin** can move the lock date back with a written reason (activity log), fix, and lock again.
- **Approval chains:** per-business rules for **expenses, bills, purchase orders and timesheets**.
- **Bank reconciliation:** **rebuild lean** on the existing tables (no demo seeding); the old parked screen goes.

## What exists (audit, 2026-12-02)
- Bills (`DRAFT/OPEN/PARTIALLY_PAID/PAID/VOID`), bill payments, expenses (`DRAFT/PENDING_APPROVAL/APPROVED/PAID/REJECTED/VOID`, one fixed approval step by MANAGER+), purchase orders, journals; all post through `postToLedger` / expense journals.
- Customer credit notes with use-on-invoice and refunds (`actions/sales/credit-notes.ts`) — the model for vendor credits. Recurring invoices (`recurring_profiles`, daily job) — the model for recurring bills/expenses.
- Projects: members with hourly rates, time entries (`isBillable`, `isBilled`), `createProjectInvoice` bills unbilled billable hours once. No weekly timesheet screen, no approval, no date range.
- Bank: `bank_accounts`, `bank_statements`, `bank_transactions` tables; parked 1,900-line screen with demo seeding (`NEXT_PUBLIC_ENABLE_PARKED_MODULES`).
- No period lock, no vendor credits, no approval rules.

## Rules that apply throughout
- Money with `roundMoney`, documents in the ledger via `postToLedger`, business's calendar days, tenant-scoped, every change audited; migrations shown to the owner before applying; no invented data.
- From Step 1 on, every new write path checks the lock date.

## Steps (each its own commit, checked in the browser, pushed with the owner's OK)

### Step 0: Plan ✅ 2026-12-02

### Step 1: Transaction locking ✅ done 2026-12-02 (no migration)
> Built: `settings.books.lockDate`; `src/lib/period-lock.ts` (`assertOpenPeriod`/`assertOpenPeriodIn`/`lockProblem`) over the pure `period-lock-rules.ts` (typed dates are their UTC-midnight day; timestamps such as "now" are the business's own day, so documents dated today are never locked; an unreadable date counts as locked). Checked in: invoices (create, edit (old and new date), issue, convert proforma, delete with their payments), credit notes (create, apply (today), refund, void), payments (create, delete), bills (create, edit, delete with payments, status change with payments), expenses (create, status, void), manual journals, pay runs (generate, approve, delete by month end; mark paid today), opening balances. Conversions and recurring documents are dated today, so never locked. The ledger refuses to void or re-post a journal in the locked period (the action rolls back; postToLedger and Rebuild report it). Finance → Lock period (`/finance/lock`, menu): admins set the date (before today), opening a locked period needs a reason; history from the activity log (`PERIOD_LOCK_CHANGED`). Tests `period-lock.test.ts`, `period-lock.int.test.ts`. Shortcut noted in code: the lock is read before each action's transaction.
- Lock date in `settings.books.lockDate` (no migration); Settings → (Finance) Lock period: admin sets it; moving it back needs a reason; history in the activity log.
- One check `assertOpenPeriod(tenantId, ...dates)` (`src/lib/period-lock.ts`) on every create/edit/delete/void/status change of invoices, credit notes (and their uses/refunds), payments, bills, bill payments, expenses, journals, payroll runs, and the old date of an edited document too. Ledger rebuild leaves locked periods' journals alone.

### Step 2: Vendor credits ✅ done 2026-12-02 (migration `25_vendor_credits` applied)
> Built: `vendor_credits` (+ items, refunds), numbers VC-0001…, actions `actions/finance/vendor-credits.ts` (Finance FULL to create/use/refund/void; lines and tax worked out on the server; locked periods respected). Ledger kinds `vendorCredit` (debit Payables; credit Purchases, or Cost of goods in the split of the bill it was raised against; credit Input tax) and `vendorCreditRefund` (debit Bank/Cash, credit Payables). Using a credit on a bill is a no-cash payment on the bill (`VC-APPLY:<number>`, no journal) so bill status and payables ageing follow; deleting that use, or the bill, gives the credit back (`src/lib/credit-uses.ts`, also for customer credit notes used on invoices, which had the same gap); a bill a credit was used on can't be voided until the use is undone. Reports: P&L purchases/COGS less vendor credits; Tax Summary input tax less vendor credits; Vendor balances gets a Credits column and "paid" leaves credit uses out; cash flow leaves credit uses out (customer ones were counted as cash before) and now counts refunds from suppliers (in) and to customers (out); Payments totals leave credit uses out; Day book labels credit notes, vendor credits and their refunds. Screens: Finance → Vendor Credits (list + detail like credit notes, New with the bill optional, Use on a bill, Refund received, Void); "Vendor credit" button on a bill. Test `vendor-credits.int.test.ts`.
- `vendor_credits` (+ lines, applications to bills, refunds received): like customer credit notes; ledger (AP debit, expense/tax credit); list + detail screen like bills; use on a bill, record a refund from the vendor, void.

### Step 3: Recurring bills and expenses ✅ done 2026-12-02 (migration `26_recurring_purchases` applied)
> Built: `recurring_purchases` + `recurring_purchase_runs` (one draft per schedule per day), `src/lib/recurring-purchases.ts` (`nextRunAfter` on calendar days like recurring invoices, `runSchedule`, `runDueRecurringPurchases` in the daily job within its time budget). Each run day makes a DRAFT bill (placeholder number RB-YYYYMMDD-xxxxxx to replace with the supplier's; due after the schedule's days) or an expense waiting for approval (Approve / Mark paid on Expenses puts it in the books), catches up missed days (12 at most a run), skips days in a locked period, stops after its end day, and notifies whoever set it up (link to draft bills or expenses). A schedule whose vendor, account or item was deleted is paused with a notification instead of failing daily. Actions `actions/finance/recurring-purchases.ts` (Finance EDIT to set up, pause, resume (no drafts for paused days), stop; FULL to delete; never a past date). Screen Finance → Recurring Bills & Expenses (`/finance/recurring`, list + form). Tests `recurring-purchases.test.ts`, `recurring-purchases.int.test.ts`.
- Recurring profiles for bills and expenses (vendor/category, lines, frequency, next date); the daily job creates drafts and notifies; list screen like Recurring invoices; pause/stop.

### Step 4: Approval chains ✅ done 2026-12-02 (migration `27_approval_chains` applied)
> Built: `approval_rules`, `approval_requests` (the levels as they were), `approval_actions`; engine `src/lib/approvals.ts` (`ruleFor` by amount in the business's currency, the strictest rule when no rate is known; `approversFor`: a person, any admin, a manager with Full access to the module, the submitter's own manager; `canDecide`: never your own, an admin who is the only approver with a note, and a level nobody but the submitter could decide falls to the admins; `gate`: OK / opens a request and waits; `unchanged` keeps expense and order requests as they are). Actions `actions/approvals.ts` (rules: admins; decide with row lock, rejection needs a reason, the submitter is notified; status per document). Gates: bills (create opened, edit, out of draft: wait as draft; an edit to amount, supplier or currency cancels earlier approvals; back to draft leaves the supplier statement), expenses (created approved/paid or approving/paying a pending or rejected one: waits as pending approval; final approval = approved, rejection = rejected), purchase orders (out of draft: final approval = approved; billing a draft or cancelled order refused, the bill follows the bill rule), recurring expense drafts. An approved bill opens, posts and goes on the supplier statement (`src/lib/bill-statement.ts`). Screens: Approvals (`/approvals`, menu, every member: what waits for me, approve / reject with a reason), Finance → Approval Rules (admins, per document type, up to 3 levels), approval card on the bill page. Timesheets: rules can be set now; what a decision does comes with Step 5. Test `approvals.int.test.ts`.
- `approval_rules` per document type (expenses, bills, purchase orders, timesheets): conditions (amount over, category/vendor optional) → ordered approvers (a role, a person, or the submitter's manager); documents carry their approval state and steps; approvers see "Waiting for my approval"; a document can't move on (pay, open, send, bill) until approved; rejection with a reason.

### Step 5: Timesheets
- Weekly timesheet per person (projects × days, billable flag), submit → approval (Step 4 rules), approved hours only are billed; "Invoice time" on the project for a date range; time already billed is locked.

### Step 6: Bank reconciliation (rebuild)
- Bank accounts linked to ledger accounts; import a statement CSV (map columns once per account, saved), duplicates skipped; match each line to a payment, bill payment, expense or journal (suggestions by amount/date/reference), or create an expense/transfer from it; reconciled vs ledger balance; finish a statement. Old screen and its demo seeding removed.

### Step 7: Check everything
- tsc, lint, unit + integration tests, axe sweep light/dark at four widths, Chrome as Fixo, docs.
