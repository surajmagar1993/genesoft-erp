# Phase 1 plan: Books screens (from ZOHO_COMPARISON.md)

> **Written:** 2026-11-29 | **Status:** plan, waiting for the owner's go-ahead | Comparison: `ZOHO_COMPARISON.md`

## Owner decisions (2026-11-29)
- **First phase:** Books screens (Part 3, Phase 1).
- **Look:** orange accent (the logo colour) for buttons, the active menu item and links. The **sidebar stays light**. Dark mode still follows the device.
- **Leave types** (for the HR phase, later): each business defines its own leave types, replacing the fixed six. This needs a migration, and today's leave records are kept and mapped.
- **Approvals:** stay by role (manager / admin) for now. Approval chains come later.

## Goal
Every sales and purchase document works the way invoices do now: the list on the left, and the open record beside it with its actions. Lists read like Zoho Books: compact, with balances, overdue days, summary figures, saved views and bulk actions. Customers get a full 360° page.

## Steps (each one is its own commit, checked in the browser, pushed with the owner's OK)

### Step 0: Look ✅ done 2026-11-29 (orange #9D500B light / #F28C33 dark, Inter, compact tables, `text-xl` titles; axe WCAG clean on 30 tenant and 20 Super Admin pages, light and dark; the "avatar overlap" was the dev-only Next.js button)
- Use the Inter font that is already loaded: `--font-sans` points at the missing `--font-geist-sans`.
- Orange accent tokens (`--primary`, `--ring`, the active sidebar item, links) in light and dark mode. Text contrast stays at least 4.5:1: white text on orange buttons needs a dark-enough orange, so pick the shade by measuring it.
- Compact list style shared by every list: 13 px rows about 48 px tall, 11 px uppercase grey headers on a tinted band, thin row dividers, coloured status text in lists (pills stay on detail views), page titles about 20 px with no subtitle on list pages.
- Fix the sidebar avatar that overlaps the user's name.

### Step 1: Shared list-and-detail workspace ✅ done 2026-11-29 (on invoices; email-send statement bug fixed)
- Turn the invoice-only parts into shared ones: `InvoiceWorkspace` becomes `DocumentWorkspace`, and `InvoiceListPane` becomes `DocumentListPane` (search, filters and page kept in the URL, highlighted selected row, `ListPager`, phone back link).
- **Saved views** in the list title ("All", "Draft", "Unpaid", "Overdue", …), kept in the URL.
- **Bulk select** with an action bar: export CSV for every list; mark as sent and delete drafts where allowed. All of it goes through the existing actions with the same role checks.

### Step 2: Quotes ✅ done 2026-11-29
- List + detail: the quote shown in the business's template, a header with Send, PDF, Edit, Convert to order / invoice and More (Mark accepted / declined, delete).
- A "What's next?" banner on drafts (Send / Mark as sent).

### Step 3: Sales orders ✅ done 2026-11-29 (plus code-review fixes on Steps 1–3)
- List + detail with the same pattern; Convert to invoice (keeps the quotation number); status actions.

### Step 4: Customers (360° page) ✅ done 2026-11-29
> Built: list + detail (views All / Businesses / Individuals / Owe you money / In credit, Import/Export), amount strip (receivables, overdue, unused credits, total invoiced), New transaction → invoice / quote / order for that customer, tabs Overview (details, tax IDs, addresses, 6-month invoiced chart, portal), Transactions, Statement (date range, opening balance, CSV), Activity (notes + tasks). Left for later: statement PDF and share link, an audit-log timeline in Activity.
- List + detail with tabs:
  - **Overview:** billing and shipping address, contact details, tax IDs, payment terms, receivables, unused credits, opening balance, income chart.
  - **Transactions:** invoices, payments, credit notes, quotes and orders.
  - **Statement:** the existing ledger table with a date range, PDF and a share link.
  - **Activity:** a timeline from the tenant audit log and communications.
- Customer list columns: name, company, email, phone, receivables, unused credits.

### Step 5: Bills and credit notes ✅ done 2026-11-29
> Built: bills list + detail (views All / Drafts / Unpaid / Overdue / Paid / Void, "Overdue by N days · X due", bulk Delete drafts for managers, Record payment); credit notes list + detail (views All / Credit left / Used or refunded / Void; amount strip, Use on an invoice, Refund, Void) and a full-page New credit note form (the 1,232-line client and its demo seeder are gone). Left for later: credit note PDF/email, "Create credit note" from an invoice.
- **Bills:** list + detail, Balance due, Overdue by N days, Record payment.
- **Credit notes:** list + detail (the 1,232-line client becomes list + view); Apply to invoice; Refund.

### Step 6: Items (products) ✅ done 2026-11-29
> Built: list + detail (views All / Goods / Services / Low on stock / Inactive, search by name, SKU, code or category, Import/Export), item page with selling price, last purchase price (from the newest supplier bill; there's no stored purchase price), stock on hand and units sold, details with the tax rate, stock by warehouse, and the latest 20 lines sold on invoices and bought on bills. Menu renamed Products → Items. Left for later: a stored purchase price and account fields (needs a migration).
- List + detail: sales and purchase price, description and account side by side, stock on hand per warehouse, HSN/unit, and transactions (where the item was sold or bought).

### Step 7: Invoices list polish ✅ done 2026-11-30 ("Payment due" strip from `getInvoiceDueSummary`, balance due in rows and CSV, "What's next?" on drafts)
- **Summary strip:** overdue, due today, due within 30 days, worked out on the server from the saved balances.
- **Balance due** and **"Overdue by N days"** in the rows.
- A "What's next?" banner on draft invoices, with **Mark as sent** (no email).

### Step 8: Check everything ✅ done 2026-11-30 (Phase 1 complete)
- `tsc`, lint, unit and integration tests (add tests for the list loaders, bulk actions and the customer statement range).
- An axe sweep of all changed pages in light and dark mode, and phone widths (390 / 768 / 1024 / 1366).
- Full-screen Chrome check as Fixo (read-only on real data) and as Super Admin where it applies.
- Docs: CLAUDE.md design patterns, REMAINING_TASKS, TASK_TRACKER, memory, graphify.

## Rules that apply throughout
- Tenant checks on every id (`findFirst({ id, tenantId })`) and referenced ids through `assertTenantRefs`. Writes use `getTenantWriterId`; deletes and voids use `getTenantManagerId`.
- Money comes from the saved totals, never recounted in the browser. Status changes on documents with a ledger call `postToLedger`.
- No invented data and no placeholder examples. Every new field gets a label; every list gets paging.
- No database migration in Phase 1: saved views and list layouts live in the URL.

## Not in Phase 1 (later phases)
- Payment terms that fill the due date, discount and tax on each line, unsaved-changes warning, Save and Send, attachments (Phase 3).
- Reports center (Phase 4).
- HR: own leave types, balances, holidays, shifts, My Space (Phase 2).
- Bank feeds, approval chains, custom fields (Phase 6).
