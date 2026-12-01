# Genesoft ERP vs Zoho Books + Zoho People

> **Written:** 2026-11-29 | **Status:** Phases 1–5 done (`PHASE1_PLAN.md` … `PHASE5_PLAN.md`); Phase 6 in progress (`PHASE6_PLAN.md`, scope chosen 2026-12-02) | Built since: Standard Tax Invoice (India + Saudi samples), Powered-by footer, Phase 1 Steps 0–2 (look, shared list-and-detail screen with saved views and bulk actions, quotes)

## How this was done
- Zoho Books and Zoho People were opened in the owner's own Zoho account in a full-screen Chrome window (ECC chrome-devtools). Everything was read-only: nothing was saved, sent or changed in Books.
- Zoho People was on the Free edition, so most services were locked. At the owner's request a **Zoho People Enterprise 30-day trial** was started on 2026-11-29. No card was asked. It ends around **2026-12-29** and the account then goes back to Free.
- For services with no data on a new account, the menus, settings and "Getting Started" pages were read. They were not filled in with test data.
- None of the owner's Zoho business data (customers, amounts, bank or tax details) is recorded here. Only screens, menus and workflows are.
- Goal: match Zoho's **workflows and screen patterns**, not its branding.

## Summary of findings
- **Modules:** Genesoft covers most Zoho Books modules (plus CRM, rentals and payroll that Zoho sells separately). It is behind on list/detail screens, customer statements, payment terms, banking feeds and reports (Zoho has 104).
- **HR:** Zoho People has 19 services. Genesoft has the basics of most (employees, attendance, leave, payroll, plus parked performance/recruitment/training), each much thinner. The biggest gaps are leave policies and balances, shifts, timesheets, onboarding and offboarding, and HR reports. **Payroll is our advantage:** Zoho People has none.
- **Design:** Zoho uses a brand accent colour (orange in Books, blue in People), a dark navy sidebar, Inter at 13 px, and compact ~51 px table rows with small uppercase headers. Genesoft is black-and-white with a light sidebar, 30 px page titles and roomy cards. **Bug found:** Genesoft loads Inter but never uses it (`--font-sans` points at the missing `--font-geist-sans`). See Part 2b.
- **Plan:** six phases in Part 3, plus open questions to settle before building.

---

## Part 1: Zoho Books vs Genesoft (accounting, sales, purchases)

### Menu and modules

| Zoho Books menu | Items in it | Genesoft |
|---|---|---|
| Home | Dashboard | Dashboard |
| Items | Items | Inventory → Products |
| Inventory | Inventory adjustments | Inventory (adjust, transfer, warehouses) |
| Sales | Customers, Quotes, Sales Orders, Invoices, Recurring Invoices, Delivery Challans, Payment Links, Payments Received, Credit Notes, e-Way Bills | Customers, Quotes, Orders, Invoices, Recurring, Credit Notes. e-Way is hidden. **Missing:** delivery challans, a Payments Received list. Payment links were removed on purpose |
| Purchases | Vendors, Expenses, Recurring Expenses, Purchase Orders, Bills, Recurring Bills, Payments Made, Vendor Credits | Vendors, Purchase Orders, Bills, Expenses. **Missing:** recurring expenses and bills, a Payments Made list, vendor credits |
| Time Tracking | Projects, Timesheet | Projects with time entries |
| Banking | Bank accounts, feeds, rules | Bank reconciliation exists but is switched off |
| Filing & Compliance | GST filing | Hidden behind `NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES` |
| Accountant | Manual Journals, Bulk Update, Currency Adjustments, Chart of Accounts, Budgets, Transaction Locking | General ledger, journals, chart of accounts. Budgets are switched off. **Missing:** bulk update, currency adjustments, transaction locking |
| Reports | 104 reports in 18 categories, scheduled delivery | A handful of reports. The report builder is switched off |
| Documents | File store | None |

### Screen patterns

| Zoho Books pattern | Where it appears | Genesoft today |
|---|---|---|
| **List on the left, record opens beside it** | Every document and contact | Invoices only (since f9de7c3) |
| **Saved views** ("Active Customers", "Unpaid", etc.) and advanced search | Every list | Filters only |
| **Summary strip** above a list (overdue, due today, due in 30 days) | Invoices, Bills | No |
| **Balance due** and "Overdue by N days" columns | Invoices, Bills | Status badge only |
| **Unused amount / unused credits** columns | Payments, Customers | No |
| Bulk select with bulk actions | Every list | No |
| "+" next to each menu item for quick create | Sidebar | No |
| 200 rows per page | Lists | Paging exists (`ListPager`) |
| **"What's next?" banner** (Send / Mark as Sent) and Draft ribbon on a document | Invoice detail | No |
| Header actions: Edit, Send, Share, PDF/Print, Record Payment, More | Invoice detail | Done (f9de7c3) |
| **Journal tab** on each document | Invoice detail | Not shown on the document |
| **Customer page** tabs: Overview, Comments, Transactions, Mails, Statement | Customers | Customer page without these tabs |
| Customer overview: several addresses, contact persons, payment terms, receivables per currency, unused credits, "Share unpaid invoices", opening balance, income chart, **activity timeline** | Customers | Partly |
| Items: purchase and sales details side by side (description and rate for each), stock on hand, HSN, unit, image | Items | Single price and description |
| Banking: live feed, cash in hand, bank balance, uncategorised transactions, bank vs books amounts, auto-categorise rules | Banking | Switched off |
| **Unsaved-changes warning** when leaving a form | Every form | No |

### New-invoice form

| Zoho Books | Genesoft |
|---|---|
| Payment terms (Net 15/30…) that fill the due date | Due date typed by hand |
| Salesperson | No |
| Discount and tax on each line | Discount on the whole document; tax on each line |
| Bulk add items | No |
| TDS/TCS, Adjustment line | No |
| Attachments | No |
| Save as Draft / **Save and Send** / Make Recurring | Save only |
| One page | One page (since 320b86b) |

### Where Genesoft is already ahead or level
- One-page invoice form with a summary column that stays in view.
- Five invoice layouts plus brand colour, sections and default text.
- Taxes for many countries (India GST, single VAT/GST elsewhere, KSA QR).
- Ledger built from the documents, with a "Rebuild ledger" button.
- CRM (leads, deals), rentals and HR/payroll in the same product. Zoho needs separate apps for these.

---

## Part 2: Zoho People vs Genesoft HR

### Layout
- **Icon rail** on the left: Home, Onboarding, Leave Tracker, Attendance, Time Tracker, Performance, LMS, More, Operations, Reports.
- Home has two parts:
  - **My Space:** Overview, Dashboard, Calendar, Delegation. The overview shows a check-in widget and greeting, then tabs for Activities, Feeds, Profile, Approvals, Leave, Attendance, Time Logs, Timesheets, Jobs, Files, Career History, HR Help Desk and Goals.
  - **Organization:** Overview, Announcements, Policies, Employee Tree, Department Tree, Directory, Birthday Folks, New Hires, Calendar.
- Every service has **My Data / Team** views. Settings for every service use the same tabs: **Configuration, Extend Service (custom fields), Approvals, Automation, Permissions**.
- Settings home is a grid of tiles, one per service (19, plus custom services).

### Services

| Zoho service | What it does | Genesoft today |
|---|---|---|
| **Employee Information** | Profiles, dual reporting, employee ID rules, statuses, career history. Department, location and designation change processes. Custom field repository | Employee records, departments, designations. Changes are made by editing the record |
| **Onboarding** | Candidate and employee onboarding flows, offer and appointment letters | Recruitment exists but is switched off. No onboarding |
| **Leave Tracker** | Leave policies, balances, compensatory off, work calendar, pay period, request rules, holidays, encashment, loss of pay. Team availability. Year switch | **6 fixed leave types (`LeaveType` enum); no policies, entitlements, balances, holidays or comp-off** |
| **Attendance** | Weekly timeline (one row per day: weekend/absent/hours) with a **Check-in** button and shift name. Summary bar: payable days, present, on duty, paid leave, holidays, weekend. Settings: methods (correction requests, hourly permission, breaks, photo check-in), pay period, reports, FTP/biometric plugin | Clock in/out from the portal, daily `Attendance` row with hours. No corrections, breaks or summary |
| **Shifts** | Manage shifts, shift patterns and rotation, automatic assignment. Who may view and edit shift mapping. Reason required for changes, notify on change. **Shift allowance** with minimum hours | None |
| **Time Tracker** | Time logs, timesheets with approval, policies, **overtime policies**, **job scheduling** (planned vs actual), **billing clients from logged hours**, pay period, breaks | Project time entries only. Not billed, not approved |
| **Performance** | Review methods, KRAs, goals, skill sets, competencies. 360° feedback, self review, several reviewers | Appraisal cycles, self and manager reviews, goals (switched off) |
| **Compensation** | Salary packages per group, **salary revisions with revision letters**, reports, permissions | Salary structures, pay runs, payslips, PF/ESI rules (`payroll-rules.ts`). **Payroll is our advantage: Zoho People has none** |
| **Offboarding** | Exit flows with notice period, **clearances** (handover, asset return, approvals), **exit interview**, relieving and experience letters, tracking timeline | None |
| **Benefits** | Plan years, enrolment windows, plans with eligibility rules, dependants | None |
| **HR Help Desk** | Employee queries by category ("General", "Ask your manager"), routing, feedback | None |
| **Employee Engagement** | Surveys, including eNPS (0–10) | None |
| **LMS** | Courses, catalogue, calendar, moderation, course requests, grading, feedback, discussions | Training programmes and enrolments (switched off) |
| **OKR** | Objectives and key results | Goals only |
| **HR Letters** | Address proof, bonafide and experience letter requests | None |
| **Files** | Employee and company documents, acknowledgement and consent receipts | None |
| **Travel / Tasks** | Travel requests; HR tasks | Tasks exist in Projects and CRM only |
| **Approvals / Automation** | Multi-level approval chains and workflows per service | Fixed approvals in code; `fireWorkflowEvent` exists |

### Zoho People reports (organization level)
- **Employee:** dashboard, headcount, addition trend, attrition trend, career history, distribution, diversity, experience-wise exit.
- **Leave:** daily status, resource availability, leave balance, booked vs balance, type-wise summary, encashment, loss of pay, leave data for payroll.
- **Attendance:** daily status, early/late check-in and check-out, present/absent, presence hours, attendance data for payroll, **muster roll**, consecutive absences.
- **Time:** time logs, jobs status, projects status, client hours, employee hours, scheduled vs worked, timesheet data for payroll.
- **Also:** LMS, Files, Compensation (salary distribution, current salary, trend) and OKR.
- Views: My, Team, Organization, Analytics, and **scheduled reports**.

Genesoft has none of these for HR.

---

## Part 2b: Design and theme (measured 2026-11-29)

These values were read from the live pages with the browser's computed styles. Sources:
- Zoho Books: the Invoices list.
- Zoho People: Leave Tracker.
- Genesoft: Quotations on the local dev server, in light and dark mode.

### Look and feel at a glance
| | Zoho Books | Zoho People | Genesoft |
|---|---|---|---|
| Character | Coloured, compact, business-like | Coloured, airy, icon-led | Black-and-white (default shadcn neutral), spacious |
| Brand / accent colour | **Orange `#FD9134`**: primary buttons, active menu item, "+" | **Blue `#0088FF`**: active rail icon, "+" | **None**: near-black `#1A1A1A` buttons in light mode, near-white in dark. Orange appears only in the logo |
| Links | Blue `#1C5BD9`, weight 500 | Blue | No distinct link colour in lists |

### Layout frame
| | Zoho Books | Zoho People | Genesoft |
|---|---|---|---|
| Sidebar | **Dark navy `#21263C`**, 220 px, light text `#EBEAF2` | **Icon rail** 68 px, navy `#1C2655`, 10 px labels under the icons | **Light grey `#F9F9F9`** (dark mode `#262626`), 255 px, black text |
| Active menu item | Filled orange pill, white text, radius 6 px | Blue 40 px square, radius 8 px | Faint grey background, weight 500 |
| Top bar | 48 px, pale lavender `#F7F7FE`, search on the left, org name, orange "+", icons | 48 px, **navy `#2E3B61`**, white tabs in the bar | 56 px, transparent with a 1 px border, "Go to a page…" (Ctrl K), bell |
| Second-level tabs | Underlined tabs | White strip with underlined tabs | Tabs only inside pages |
| Content background | White | **Light grey** with white cards | White; summary cards and the list sit in bordered cards |

### Typography
| | Zoho Books | Zoho People | Genesoft |
|---|---|---|---|
| Font | **Inter** | Zoho Puvi (their own) | **System font**. Inter is loaded in `src/app/layout.tsx` (`--font-inter`), but `globals.css` sets `--font-sans: var(--font-geist-sans)`, which is never defined. **Bug: our chosen font isn't used** |
| Base size | **13 px**, line height 1.6 | 14 px | 14 px in lists, 16 px body |
| Page title | **18 px / 600**, e.g. "All Invoices ▾", which is also the saved-view menu | 14 px tabs | **30 px / 700** "Quotations" plus a subtitle line |
| Table header | **11 px, UPPERCASE, 600, grey `#6C718A`, tinted background `#F9F9FB`** | — | 14 px / 500, normal case, no background |
| Table text | 13 px, black | — | 14 px |

### Density
| | Zoho Books | Genesoft |
|---|---|---|
| Table row height | **~51 px** (one line, padding 12/15) | **96 px** on Quotations (two lines per row); invoices pane ~56 px |
| Row divider | 1 px `#EBEAF2` | Border on the card, rows mostly without dividers |
| Buttons | 33 px tall, radius ~5 px, 13 px text, split "New ▾" button | 32–36 px, radius 8 px, 14 px / 500 |
| Inputs | 34 px, tinted background `#EDEDF7`, no border | 36 px, 1 px border, radius 8 px |
| Cards | Few; lists are full-width tables | Cards with radius 14 px, padding 24 px, soft shadow. The summary card takes a lot of height (e.g. "TOTAL 0") |
| Status | **Coloured text, no pill**: DRAFT grey `#879697` uppercase, "Overdue by N days" orange `#F76831` | Pill badges (shadcn `Badge`) |
| Filters | View menu in the title + filter icon | Row of pill buttons (All / Draft / Sent …) |

### Dark mode
- **Zoho Books:** has an appearance setting. Not switched, to keep the account unchanged.
- **Zoho People:** has a "Switch to night mode" button. Also left untouched.
- **Genesoft:** follows the device automatically (dark measured: page `#0A0A0A`, sidebar `#262626`, white primary button).

### Other things noticed on Genesoft
- The avatar circle at the bottom of the sidebar overlaps the user's name.
- Quotations still uses the old layout (summary card, then a list card with pill filters), unlike the new invoices split view.

### Design suggestions (not done; for planning)
1. **Fix the font:** point `--font-sans` at `--font-inter`. This is a one-line change, and Inter is what Zoho Books uses.
2. **Pick a brand accent colour** (e.g. the logo orange) for primary buttons, the active menu item and links, instead of black/white. Keep contrast at 4.5:1 for text and 3:1 for UI parts.
3. **Dark navy sidebar** with light text and an accent-coloured active item, as an option or the default. The content area stays white.
4. **Compact lists:** 13 px text, ~48 px rows, 11 px uppercase grey headers on a tinted header row, thin row dividers, coloured status text in lists (pills stay on the detail view).
5. **Smaller page titles:** ~18–20 px / 600. The title can double as the saved-view picker ("All invoices ▾"). Drop the subtitle line on list pages.
6. **Fewer cards on list pages:** full-width table plus a slim summary strip instead of big KPI cards.
7. **HR area:** consider Zoho People's ideas: a light grey content background with white cards, My Data / Team tabs, the weekly attendance timeline.
8. Fix the sidebar avatar overlap.

---

## Part 3: Proposed plan (to be decided)

| Phase | Scope | Why |
|---|---|---|
| **1. Books screens** | List + detail for quotes, orders, bills, credit notes, customers and items (like invoices). Summary strip, saved views, Balance due / Overdue by N days, bulk actions. "What's next?" + Mark as sent. Customer Statement / Transactions tabs, activity timeline | Builds on the invoice screen already approved |
| **2. HR foundation** | Leave policies and balances, holidays, comp-off, loss of pay into payroll. Attendance weekly view with summary bar, corrections and breaks. Shifts. My Space and Organization home pages | Biggest gap; makes payroll correct |
| **3. Forms** | Payment terms → due date, salesperson, discount on each line, unsaved-changes warning, Save and Send, attachments | Daily-use speed |
| **4. Reports** | Books: AR/AP ageing, sales by customer/item/salesperson, customer balances, expenses by category, day book. HR: headcount, attrition, leave balance, muster roll, late check-ins, attendance for payroll | Zoho's strongest area |
| **5. HR lifecycle** | Onboarding checklist and offer letter. Offboarding (clearances, exit interview, relieving letter). Salary revisions with letters. HR letters, employee files | Complete employee journey |
| **6. Later / needs decisions** | Bank feeds and reconciliation, approval chains, custom fields, vendor credits, recurring bills and expenses, transaction locking, timesheets billed to clients, help desk, surveys, LMS, OKR, benefits | Larger or optional |

### Open questions for planning
1. Which phase goes first: Books Phase 1 or HR Phase 2?
2. Leave: does each business define its own leave types, replacing the fixed `LeaveType` enum? This needs a migration.
3. Should parked modules (Performance, Recruitment, Training) be switched back on as part of HR, or rebuilt?
4. Should approval chains be per business (like Zoho), or stay fixed by role (USER / MANAGER / ADMIN)?
5. Which plans (Free / Pro …) get the new HR features?
6. Design: which accent colour (logo orange or another), a dark or light sidebar, and should the compact list style come before or with Phase 1? See Part 2b.

### Owner answers (2026-11-29)
1. **First phase:** Books screens (Phase 1). The plan is in `PHASE1_PLAN.md`.
2. **Leave types:** each business defines its own (migration; existing records kept).
3. **Parked HR modules:** decide when Phase 2 starts.
4. **Approvals:** stay by role for now; approval chains later.
5. **Plans for HR features:** decide when Phase 2 starts.
6. **Design:** orange accent; **the sidebar stays light**; compact lists and the Inter font come in Phase 1, Step 0.

