# ERP & CRM Multi-Platform SaaS — Master Task Tracker

> **Last Updated:** 2026-12-27 (v22) — history up to September 2026 is kept below as written; see "October–November 2026" at the end for what changed since, and `REMAINING_TASKS.md` → "Open items" for pending work.
>
> **Was (2026-09-17, v14):** **Branch:** `main` | **P2 Progress:** 100% COMPLETE ✅ | **P3 in Progress:** Project Management & Invoice Features 100% COMPLETE ✅ | Payroll, Manufacturing, Budgets & RFQ COMPLETE ✅

## Brainstorming Phase ✅
- [x] Define purpose & scale
- [x] Choose cross-platform strategy
- [x] Select tech stack
- [x] Determine hosting
- [x] Analyze existing invoice
- [x] Create module checklist (128 modules)
- [x] Set module priorities
- [x] Add retail/B2C features
- [x] Understanding Lock confirmed
- [x] Design document approved

## Project Setup & Scaffolding ✅
- [x] Initialize Next.js 15 project with TypeScript
- [x] Install core dependencies (Tailwind, shadcn/ui, tRPC, Prisma)
- [x] Set up project folder structure (monorepo layout)
- [x] Configure Supabase connection
- [x] Set up Prisma schema with multi-tenant core tables
- [x] Configure authentication (Supabase Auth + @supabase/ssr)
- [x] Build app shell (sidebar, navigation, layout)
- [x] Push initial codebase to GitHub repository

## Supabase Integration & Live Testing ✅
- [x] Unified Supabase client (`src/lib/supabase/client.ts`) and server (`src/lib/supabase/server.ts`) utilities
- [x] Created `crm_migration.sql` — tenants, profiles, contacts, leads, deals tables with RLS
- [x] Fixed missing `companies` table (was absent from original migration SQL)
- [x] Applied full migration to Supabase — all 6 tables confirmed live
- [x] Supabase Auth: email confirmation disabled for dev; login working end-to-end
- [x] Live browser verified: Dashboard, Contacts, Companies, Leads, Deals pages all load error-free
- [x] User account `suraj.magar1993@gmail.com` created and login confirmed

## Global UI Alignment & Standardization ✅
- [x] Standardize page wrappers (remove redundant padding in Sales pages)
- [x] Unified heading styles (convert h2 to h1 across all modules)
- [x] Consistent search bar widths
- [x] Implement responsive 4-column stats grids on all major listing pages
- [x] Verify alignment after standardization
- [x] Convert modals to full pages (Contacts, Companies, Leads, Deals)
- [x] **ERP-Wide Placeholder Cleanup** — Removed all hardcoded example values (e.g., "QT-2024-001") from form fields across ALL modules ✅ (2026-04-08)

---

## 🔴 P1 — MVP Launch (Month 1-3)

### CRM — Customer Relationship Management
- [x] **Contacts Management** — page live, Supabase-connected
- [x] **Company/Organization Management** — page live, migration fix applied
- [x] **Deals / Opportunities** — (Standardized: Pagination & Filtering) ✅ Done
- [x] **Lead Management** — (Standardized: Pagination & Filtering) ✅ Done
- [x] **Tasks & Activities** — Prisma model, server actions, and shared component ✅
- [x] **Notes & Communication Log** — CommunicationLog model, server actions, EntityCommunications timeline UI ✅
- [x] **CRUD forms (create/edit/delete)** — Contacts, Leads, Deals, Companies all have NEW + EDIT pages
- [x] **Company interface type-safety fix** — added optional `gstin`, `country_code` fields
- [x] **Git commit & push** — all CRM changes pushed to `main` on GitHub (commit `bc3ce3c`)
- [x] **Vercel env prep** — `.env.local` exported as `env_vercel.txt` on Desktop
- [x] **Dashboard KPI cards** — connected to live Supabase counts (commit `c509ff8`)
- [x] **Tenant-scoped RLS** — `get-tenant-id.ts` helper; all CRM actions scope by `tenant_id`
- [x] **Lead Detail Page** — Unified tabbed view with Overview + Integrated Tasks ✅
- [x] **`getById` helpers** — `getLeadById`, `getDealById`, `getContactById`, `getCompanyById` added

### Retail / Individual Customer Management
- [x] **Customer Types (B2B / B2C)**
- [x] **Quick Contact Creation**
- [x] **Customer Groups / Segments**
- [x] **Customer Credit Limit**
- [x] **Customer Ledger / Statement** ✅

### Sales & Commerce
- [x] **Products Catalog**
- [x] **Services Catalog**
- [x] **Sales Orders** — (Standardized: Pagination & Filtering) ✅ Done
- [x] **Quotations / Estimates** — (Standardized: Pagination & Filtering) ✅ Done
- [x] **Invoicing** — Full CRUD live, tenant-scoped, Supabase-connected
  - `invoices` + `invoice_line_items` tables with RLS (tenant-scoped via `my_tenant_id()`)
  - `updated_at` auto-trigger applied and verified
  - Server actions: `getInvoices`, `getInvoiceById`, `createInvoice`, `updateInvoice`, `deleteInvoice`
  - (Standardized: Pagination & Filtering / Prisma mapping fix) ✅ Done
  - List page: stats cards, search, status filter, table with actions
  - New/Edit invoice pages wired to server actions
  - All mock data removed — 100% live data
  - DB migration verified via Supabase MCP
- [x] **Payment Tracking** — DB + UI + Server Actions for partial payments ✅
- [x] **Invoice PDF Export** — `export const dynamic = "force-dynamic"` applied to `/api/invoices/[id]/pdf/route.ts` — build-time error resolved ✅ (2026-04-08)

### Finance & Accounting (Core)
- [x] **Chart of Accounts** — CRUD, seed Indian CoA (39 accounts), hierarchical UI ✅
- [x] **Accounts Receivable (AR)** — aging buckets, top debtors ✅
- [x] **Accounts Payable (AP)** — Bills CRUD, AP dashboard, vendor payments, bill edit ✅
- [x] **Financial Reports (Basic)** — P&L, Revenue Trend, Cash Flow, Working Capital ✅
- [x] **Multi-Currency Support** — INR, USD, AED, SAR with exchange rate-aware ledger ✅

### Multi-Country Tax & Compliance (India) ✅
- [x] **GST (CGST + SGST + IGST) Logic & Engine**
- [x] **HSN / SAC Codes** (Added to Schema/UI)
- [x] **GSTIN Validation**
- [x] **Place of Supply Rules**
- [x] **MSME / Udyam Display**

### Invoice Design & Features ✅
- [x] Tax Invoice PDF Template
- [x] Company Header (Logo, GSTIN, MSME/Udyam)
- [x] Bill To / Ship To Formatting
- [x] HSN/SAC Column
- [x] Split Tax Columns (CGST/SGST/IGST)
- [x] HSN/SAC Summary Table
- [x] Total In Words
- [x] Payment Bank Details
- [x] Invoice Numbering Sequence
- [x] PDF Generation
- [x] Email Invoice

### Administration & Settings
- [x] **Multi-Tenant Management** (Schema complete)
- [x] **User Roles & Permissions** (Schema complete)
- [x] **Company Settings (UI)** — Logo, Address, Bank details, Tax Groups ✅
- [x] **Notification System** — In-app with unread tracking, cross-module triggers ✅
- [x] **Import / Export Data** — Bulk CSV import for Contacts & Products ✅

### SaaS Super Admin Command Center ✅ (2026-04-08)
- [x] **Platform Stats** — `getPlatformStats()` for KPI cards
- [x] **Dashboard Charts** — `getDashboardCharts()` for time-series & regional data
- [x] **Database Health** — `getDatabaseHealth()` for latency and record counts
- [x] **System Logs** — `getRecentSystemLogs()` for incident feed
- [x] **Tenant Growth Chart** — `LineChart` via recharts
- [x] **Global Presence Chart** — `PieChart` via recharts
- [x] **KPI Cards** — glassmorphism, trend indicators, decorative icons
- [x] **Quick Actions Panel** — Tiles for Tenants, Tickets, Security, Settings
- [x] **Incident Monitor** — Color-coded severity feed
- [x] **`recharts` installed** ✅

### Subscription & Billing
- [x] **SaaS Infrastructure**
    - [x] Subscription Plans (Free, Pro, Enterprise)
    - [x] Razorpay Integration ✅ (the only gateway since 2026-11-13)
    - [x] Multi-tenant Data Isolation (RLS / Middleware)
    - [x] 15-Day PRO Trial Management ✅
    - [x] Live Support Chat System ✅

---

## 🟡 P2 — Growth (Month 4-6)

- [x] CRM: Email Integration (`/crm/emails`) ✅ **(2026-09-12)** — ⏸ switched off 2026-11-12
- [x] CRM: Web Forms / Lead Capture (`/crm/forms`) ✅ **(2026-09-12)** — ⏸ switched off 2026-11-12
- [x] Retail: Customer Portal (`/portal/[token]`, `/api/portal/`) ✅ **(2026-09-12)**
- [x] ~~Retail: Walk-in / POS Sales (`/sales/pos`)~~ — ❌ removed 2026-11-12
- [x] Sales: Credit Notes / Refunds (`/sales/credit-notes`) ✅ **(2026-09-12)**
- [x] Sales: Price Lists (`/sales/price-lists`) ✅ **(2026-09-12)**
- [x] Purchase: Vendor / Supplier Management (`/purchase`) ✅ **(2026-09-10)**
- [x] Purchase: Purchase Orders (`/purchase`) ✅ **(2026-09-10)**
- [x] Purchase: Bills / Vendor Invoices (AP Integration `/finance/bills`) ✅ **(2026-09-10)**
- [x] Purchase: Purchase Receipts (Warehouse Intake `/inventory`) ✅ **(2026-09-10)**
- [x] Inventory: Stock Management (`/inventory`) ✅ **(2026-09-10)**
- [x] Inventory: Barcode / QR Code Support (Code 128 / QR generator & scanner modals) ✅ **(2026-09-12)**
- [x] Inventory: Stock Adjustments & Multi-Depot Transfers ✅ **(2026-09-10)**
- [x] Finance: General Ledger (`/finance/expenses`) ✅ **(2026-09-12)** — rebuilt 2026-10 as `/finance/ledger` (`postToLedger`)
- [x] Finance: Bank Reconciliation (`/finance/bank-reconciliation`) ✅ **(2026-09-12)** — ⏸ switched off 2026-11-12 — rebuilt and back on 2026-12-02 (Phase 6 Step 6)
- [x] Finance: Expense Management (`/finance/expenses`) ✅ **(2026-09-12)**
- [x] Tax (India): TDS & TCS Calculation Engine, Form 26Q/27Q (`/finance/tds`) ✅ **(2026-09-12)** — 🙈 hidden (`NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`), not connected to government systems
- [x] Tax (India): E-Way Bill Integration (NIC/GSTN JSON exporter & distance calculator) (`/sales/eway-bills`) ✅ **(2026-09-12)** — 🙈 hidden (`NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`), not connected to government systems
- [x] Tax (India): GST Returns Data (GSTR-1, GSTR-3B & 2B Reconciliation) (`/finance/gst-returns`) ✅ **(2026-09-12)** — 🙈 hidden (`NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`), not connected to government systems
- [x] Tax (UAE): VAT (5%), TRN Validation, FAF Audit File & VAT 201 Return (`/finance/vat-uae`) ✅ **(2026-09-12)** — 🙈 hidden (`NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`), not connected to government systems
- [x] Tax (KSA): VAT (15%), ZATCA Fatoora Phase 1 & 2 E-Invoicing, TLV QR Code & Zakat (`/finance/vat-ksa`) ✅ **(2026-09-12)** — 🙈 hidden (`NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`), not connected to government systems
- [x] Tax (UK): HMRC MTD VAT 9-Box Return (20%, 5%, 0%), Modulus 97 VRN Validation (`/finance/vat-uk`) ✅ **(2026-09-12)** — 🙈 hidden (`NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`), not connected to government systems
- [x] Tax (Australia): ATO Business Activity Statement (BAS) 10% GST & PAYG (`/finance/tax-australia`) ✅ **(2026-09-12)** — 🙈 hidden (`NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`), not connected to government systems
- [x] Invoice Features: Terms & Conditions ✅ **(2026-09-12)**
- [x] Invoice Features: Authorized Signature ✅ **(2026-09-12)**
- [x] Invoice Features: Declaration / Notes ✅ **(2026-09-12)**
- [x] Invoice Features: Proforma Invoice ✅ **(2026-09-12)**
- [x] Invoice Features: Credit/Debit Note (`/sales/credit-notes`) ✅ **(2026-09-12)**
- [x] Invoice Features: Recurring Invoices (`/sales/invoices/recurring`) ✅ **(2026-09-12)**
- [x] HR: Employee Directory (`/hr`) ✅ **(2026-09-10)**
- [x] HR: Attendance Tracking (`/hr`) ✅ **(2026-09-10)**
- [x] HR: Leave Management (`/hr`) ✅ **(2026-09-10)**
- [x] Projects: Projects & Teams (`/projects`) ✅ **(2026-09-10)**
- [x] Projects: Tasks & Subtasks (Agile Kanban Board) (`/projects`) ✅ **(2026-09-10)**
- [x] Projects: Time Tracking & Deliverables (`/projects`) ✅ **(2026-09-10)**
- [x] Rentals: Asset Management (`/sales/rental`) ✅ **(2026-09-12)**
- [x] Rentals: Agreements, Returns & Invoicing (`/sales/rental`) ✅ **(2026-09-12)**
- [x] Admin: Audit Logs (expanded `AdminAuditLog` tracking platform security & governance) ✅
- [x] SaaS: Platform Security & Governance (`/admin/security`) ✅
- [x] Admin: Email Templates (`/admin/email-templates`) ✅ **(2026-09-12)**
- [x] SaaS: Tenant Management CRUD page (`/admin/tenants`, `/admin/tenants/[id]`, `/admin/tenants/new`) ✅
- [x] SaaS: Support Ticket management from Command Center (`/admin/support`, `/admin/support/[id]`) ✅
- [x] SaaS: Plan Upgrade/Downgrade (automated billing webhook sync, proration engine, `/settings`) ✅ **(2026-09-12)**
- [x] SaaS: Invoice Generation (platform B2B invoices `SAAS-INV-YYYY-XXXX`, printable receipts) ✅ **(2026-09-12)**
- [x] Integrations: WhatsApp Business API (`/crm/whatsapp`, `/api/webhooks/whatsapp`, invoice dispatch) ✅ **(2026-09-12)** — ⏸ switched off 2026-11-12
- [x] ~~Integrations: Stripe & PayPal Multi-Currency Payment Gateway Suite~~ — ❌ removed 2026-11-13 (Razorpay only) (`/settings`, `/portal/[token]`, `/api/webhooks/stripe`, `/api/webhooks/paypal`, `/sales/invoices/[id]`) ✅ **(2026-09-13)**
- [x] Tax: Tax Exemptions Suite (SEZ, Export, Govt, NGO, Reseller zero-rated supply, certificates, line items, statutory notes) ✅ **(2026-09-14)**
- [x] Inventory: Inventory Reports Studio (Asset Cost Basis vs Retail Market Value, Turnover & Velocity analysis, Multi-Depot distribution matrix, CSV & print exports `/inventory?tab=reports`) ✅ **(2026-09-14)**

---

## 🟢 P3 — Scale (Month 7+)
 
- [x] Purchase: Request for Quotation (RFQ) (`/purchase/rfq`, `/app/actions/rfq.ts`) ✅ **(2026-09-17)**
- [x] Inventory: Warehouse Management (`/inventory?tab=warehouses`) ✅ **(2026-09-10)**
- [x] Inventory: Stock Transfers (`/inventory?tab=movements`) ✅ **(2026-09-10)**
- [x] Inventory: Batch & Serial Tracking (`/inventory?tab=batch-serial`, `/app/actions/batch-serial.ts`) ✅ **(2026-09-17)** (ALL INVENTORY & WAREHOUSE COMPLETE 🏭)
- [x] Finance: Budgeting (`/finance/budgets`, `/app/actions/finance/budgets.ts`) ✅ **(2026-09-17)** (ALL FINANCE & ACCOUNTING COMPLETE 📊)
- [x] Tax (UAE): VAT Return Data, Reverse Charge (`/finance/vat-uae`) ✅ **(2026-09-12)**
- [x] Tax (KSA): Zakat Calculation (`/finance/vat-ksa`) ✅ **(2026-09-12)**
- [x] Tax (USA): Sales Tax Setup, 1099, Multi-State (`/finance/tax-us`, `/app/actions/finance/us-tax.ts`, `/lib/us-tax-engine.ts`) ✅ **(2026-09-18)** (ALL USA TAX COMPLETE 🇺🇸) — 🙈 hidden (`NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`), not connected to government systems
- [ ] Tax (Global): Withholding Tax
- [x] Invoice Features: Delivery Challan (`/sales/delivery-challans`, `/app/actions/sales/delivery-challan.ts`) ✅ **(2026-09-14)**
- [x] Invoice Features: Multi-Template Support (`/sales/invoices/templates`, `/sales/invoices/[id]`) ✅ **(2026-09-17)** (ALL INVOICE FEATURES COMPLETE 📄)
- [x] HR: Recruitment (`/hr?tab=recruitment`, `/hr/recruitment`, `/app/actions/recruitment.ts`) ✅ **(2026-09-14)**
- [x] HR: Employee Portal (`/hr/portal`, `/app/actions/hr/portal.ts`) ✅ **(2026-09-17)**
- [x] HR: Performance & Training (`/hr/performance`, `/app/actions/hr/performance.ts`) ✅ **(2026-09-17)** (ALL HR & PEOPLE COMPLETE 👥)
- [x] Projects: Milestones, Gantt, Billing (`/projects?tab=gantt`) ✅ **(2026-09-17)** (ALL PROJECT MANAGEMENT COMPLETE 📁)
- [x] Rentals: Scheduling, Returns & Damage (`/sales/rental`) ✅ **(2026-09-12)** (ALL RENTAL MANAGEMENT COMPLETE 🏠)
- [x] Manufacturing: BOM, Work Orders, QC, MRP (`/manufacturing`, `/app/actions/manufacturing.ts`) ✅ **(2026-09-14)**
- [x] Reports: Custom Report Builder (`/reports/builder`, `/app/actions/reports/builder.ts`) ✅ **(2026-09-17)** (ALL REPORTS & ANALYTICS COMPLETE 📈)
- [x] Admin: Workflow Automation (`/settings/workflows`, `/app/actions/settings/workflows.ts`) ✅ **(2026-09-18)**
- [ ] Admin: API & Webhooks
- [ ] Admin: White Labeling
- [ ] SaaS: Usage-Based Billing
- [ ] Integrations: Twilio, Tally/QuickBooks, Google/M365, Zapier/Make, Shopify/WooCommerce

---

## October–November 2026 (hardening and launch prep)
Details in `git log`, `BUG_REPORT.md` and `REMAINING_TASKS.md`.
- [x] Security: tenant isolation in code (IDOR fixes), roles (VIEWER/USER/MANAGER/ADMIN), webhooks fail closed, encrypted tenant secrets, `src/proxy.ts`, demo seeding off **(2026-10-13)**
- [x] Workflows engine + daily cron, real plan checkout (Razorpay), live pricing from Admin → Pricing **(2026-10-13)**
- [x] No invented data; multi-country basic tax; filing modules hidden **(2026-10-14)**
- [x] Marketing emails with signed unsubscribe; Settings → Data & Account (export, close workspace), Super Admin purge **(2026-10-14)**
- [x] Built-in error monitoring (System Logs + email alerts) **(2026-10-14)**
- [x] General ledger (`postToLedger`), trial balance, balance sheet, P&L fixed **(2026-10-14)**
- [x] Full module audit (`BUG_REPORT.md`): all critical/high/medium/low items fixed **(2026-10-15)**
- [x] One data path (Prisma only), per-member module access (Team & Access), invite links, plan limits & modules edited in Admin → Pricing **(2026-10-15)**
- [x] Company website genesoftinfotech.com with Super Admin CMS, legal pages, SEO, careers, IT rentals quote form **(2026-10-15 →)**
- [x] Emails, WhatsApp, Web Forms and Bank Reconciliation switched off; POS removed **(2026-11-12)**
- [x] Razorpay only (Stripe/PayPal removed); invite links shared by the admin; project-review fixes (money input checks, row locks, plan credit, grace period) **(2026-11-13)**
- [x] Accessibility, confirm dialog, CSP, dashboard on real figures, page finder (Ctrl K), database indexes **(2026-11-13)**
- [x] GitHub Actions CI (type check, lint, tests, build) **(2026-11-13)**
- [x] Sign-in security enforced: two-factor, idle timeout, login lockout, rate limits **(2026-11-13)**
- [x] Marketing email kinds and audience targeting, branded emails and plan invoices, plan currency (six regions, USD for the rest) and India-only plan tax **(2026-11-14)**
- [x] Native `<dialog>` modals with CSS animations; tab bars that scroll instead of wrapping; phone/tablet layout fixes on 13 pages; light/dark follows the device (toggles removed) **(2026-11-16)**
- [x] Domain renewed to 2027-12-05; Dependabot alerts cleared (shadcn CLI removed, minimatch override); Super Admin pages fit phone/tablet; penetration test and database fix (no direct table writes through Supabase's REST API, migration 6) **(2026-11-16)**
- [x] CRM edit pages (company, contact, deal, lead) no longer crash or lose fields; company country no longer defaults to India; the sidebar shows the business's uploaded logo; Email Templates preview in a sandboxed frame **(2026-11-17)**
- [x] Every country sees its own tax: invoice form, expenses (15% VAT for Saudi), bills, delivery challans (no fixed Maharashtra place of supply), credit notes, products, contacts, invoice templates and new tax groups no longer show GST/HSN/PAN or India defaults outside India; warehouses/vendors/contacts no longer fall back to India; guard test for server imports from `"use client"` files; `TEST_CASES.md` added **(2026-11-18)**
- [x] Invoice templates and customisation, Customers (contacts + companies merged), one-page forms for invoices/quotes/orders/products/customers, list paging, accessibility across all modules, invoices split view and redesigned invoice view **(2026-11-28/29, live at f9de7c3)**
- [x] Zoho Books + Zoho People comparison (modules, screens, design measured): `ZOHO_COMPARISON.md` **(2026-11-29)**
- [x] Standard Tax Invoice as the default layout, matching the owner's India and Saudi samples (screen + PDF, Arabic font), with Udyam, Saudi national address, CR and quotation number fields **(2026-11-29)**
- [x] "Powered by Genesoft Infotech" with the Genesoft mark on every invoice (all layouts, every country, screen and PDF) and page numbers on every PDF page **(2026-11-29)**
- [x] Phase 1 Step 0: look (Inter font, brand orange, light sidebar with orange active item, compact lists, smaller titles) **(2026-11-29)**
- [x] Phase 1 Step 1: shared list-and-detail screen with saved views and bulk actions, on invoices; email-send now adds a draft to the customer's statement **(2026-11-29)**
- [x] Phase 1 Step 2: quotes list + detail (Standard layout, PDF, email, convert to invoice / order, statuses, bulk actions) **(2026-11-29)**
- [x] Phase 1 Step 3: sales orders list + detail, plus code-review fixes on Steps 1–3 **(2026-11-29)**
- [x] Phase 1 Step 4: customers list + 360° page (overview, transactions, statement, activity), overdue amount now real **(2026-11-29)**
- [x] Phase 1 Step 5: bills and credit notes list + detail, New credit note page; code-review fixes on Step 4 **(2026-11-29)**
- [x] Phase 1 Step 6: items list + detail (prices, stock by warehouse, sold/bought lines); code-review fixes on Step 5 **(2026-11-29)**
- [x] Phase 1 Step 7: invoices list polish (Payment due strip, balance due in rows, What's next? on drafts) **(2026-11-30)**
- [x] Phase 1 Step 8: checks (tests for the invoice list loader, due summary and statement range; axe sweep light/dark at 1366/1024/768/390 clean; Super Admin pages clean) **(2026-11-30)** — Phase 1 done
- [x] Phase 2 Step 0: HR plan parts (leave, shifts, performance, recruitment) and audit **(2026-11-30)**
- [x] Phase 2 Step 1: business leave types (migration 7), HR Settings, one leave request path, real portal balances **(2026-11-30)**
- [x] Phase 2 Step 2: leave year, carry forward, balance adjustments (migration 8), Leave balances pages **(2026-11-30)**
- [x] Phase 2 Step 3: work week, holidays, comp-off (migration 9); leave and payroll count working days **(2026-11-30)**
- [x] Phase 2 Step 4: attendance week views with payable days, breaks, corrections, today's team board (migration 10) **(2026-11-30)**
- [x] Phase 2 Step 5: shifts with late/early/half-day marks, assignments from a date (migrations 11–12) **(2026-11-30)**
- [x] Phase 2 Step 6: payroll loss of pay from leave types, absences and joining date; LOP shown per person on the pay run **(2026-11-30)**
- [x] Phase 2 Step 7: My Space (upcoming holidays, manager's waiting list) and Organization (directory, departments, birthdays, new joiners, holidays) **(2026-11-30)**
- [x] Phase 2 Step 8: Performance & training rebuilt and switched back on (cycles, reviews, goals, self-review in the portal, training) **(2026-11-30)**
- [x] Phase 2 Step 9: Recruitment rebuilt and switched back on (jobs, pipeline, private CVs, interviews, Make employee, delete) **(2026-11-30)**
- [x] Phase 2 Step 10: checks (414 tests; axe 23 pages × 6 runs clean; Chrome as Fixo) **(2026-12-01)** — Phase 2 done
- [x] Phase 3 Step 1: leave-without-saving warning on 7 forms; Save and send on invoices, quotes, orders **(2026-12-01)**
- [x] Phase 3 Step 2: payment terms (customer + business default) set the due date (migration 13) **(2026-12-01)**
- [x] Phase 3 Step 3: salesperson (a team member) on invoices, quotes, orders (migration 14) **(2026-12-01)**
- [x] Phase 3 Step 4: discount on each line, % or amount, through tax, ledger, Tax Summary, PDFs, conversions and challans (migration 15) **(2026-12-01)**
- [x] Phase 3 Step 5: attachments on invoices, quotes, orders, bills; sent with emails (migration 16) **(2026-12-01)**
- [x] Phase 3 Step 6: checks (440 tests; axe 12 pages × 8 runs clean after 3 fixes; Chrome as Fixo) **(2026-12-01)** — Phase 3 done
- [ ] Open: see `REMAINING_TASKS.md` → "Open items"
- **2026-12-01 — Phase 4 Reports done:** report catalog (`/reports/all`), receivables/payables ageing (15- or 30-day steps) and customer/vendor balances, sales by customer/item/salesperson, day book, expenses by category, HR reports (headcount, joiners and leavers, leave balances, attendance register, late check-ins; Full HR only). Migrations 17 (`invoices.due_date` required) and 18 (`employees.exit_date`). Plan: `PHASE4_PLAN.md`.
- **2026-12-02 — Phase 5 HR lifecycle done** (`PHASE5_PLAN.md`, migrations 19–24): employee files (My Space and the new employee page), the business's own letter templates with printed letters on its letterhead (offer letters to candidates too), salary revisions with payroll paying each month at the salary in force (the figure is the monthly gross), onboarding and offboarding checklists ticked by HR/manager/employee, exits (clearances, exit interview, complete on/after the last day), letter requests; payroll now pays leavers up to their last working day; axe sweep 128 checks clean.
- **2026-12-02 — Phase 6 started** (`PHASE6_PLAN.md`): scope chosen by the owner (locking, vendor credits, recurring bills/expenses, approval chains, timesheets, bank reconciliation). Step 1 transaction locking done: Finance → Lock period, every dated money document checked, ledger never touches a locked journal.
- **2026-12-02 — Phase 6 Step 2 vendor credits** (migration 25): Finance → Vendor Credits; P&L, Tax Summary, vendor balances, cash flow and Payments all count them correctly; credit given back when a use is undone (customer credit notes too).
- **2026-12-02 — Phase 6 Step 3 recurring bills and expenses** (migration 26): Finance → Recurring Bills & Expenses; the daily job makes drafts to check, skips locked days, pauses a schedule whose vendor/account was deleted.
- **2026-12-02 — Phase 6 Step 4 approval chains** (migration 27): rules by amount (up to 3 levels), Approvals inbox, gates on bills, expenses and purchase orders; never your own; edits start approval again.
- **2026-12-02 — Phase 6 Step 5 timesheets** (migration 28): Projects → Timesheets (a person's week, Submit / Withdraw / Reopen), approval through the timesheet rule, frozen weeks, invoiced hours locked; with a rule only approved weeks are billed; invoice time for a date range.
- **2026-12-02 — Phase 6 Step 6 bank reconciliation rebuilt** (migration 29): Finance → Bank Reconciliation is back on: import a bank CSV (columns remembered, duplicates skipped), match lines to journal entries on the bank's ledger account (suggestions), record an expense or transfer from a line, exclude, finish a statement when it adds up; old screen and demo seeding removed.
- **2026-12-06 — Phase 6 Step 7 checks**: tsc, lint, 483 tests, axe sweep (11 screens × light/dark × 4 widths, clean), Chrome as Fixo. Phase 6 done.
- [x] Phases 2–7 done (HR foundation, Forms, Reports, HR lifecycle, Books controls, Tally export); step by step in `PHASE2_PLAN.md` … `PHASE7_PLAN.md` **(2026-12-01 → 2026-12-07)**
- [x] Rental invoices replace agreements (`RENTAL_INVOICES_PLAN.md`), rental customers page **(2026-12-09, 2026-12-16)**
- [x] Serial items (`SERIAL_ITEMS_PLAN.md`, migrations 35–36); Australian payroll super and leave; `DESIGN.md` design system **(2026-12-14 → 2026-12-16)**
- [x] CRM Emails, WhatsApp, Web Forms, RFQ, Budgets and the Report builder deleted (migration 37); trial and renewal reminders; credit note and statement PDFs **(2026-12-16)**
- [x] genesoftinfotech.com live on Vercel, spam check on, Games section (migration 38) **(2026-12-27)**
- [x] Continue with Google and Google Analytics (only after Allow) live on genesoftinfotech.com **(2026-12-27)**
