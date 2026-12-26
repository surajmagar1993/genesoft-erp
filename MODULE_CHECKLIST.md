# 📋 ERP & CRM Module Checklist (MVP Status)

> **Last Updated:** 2026-12-27. **Deleted for good on 2026-12-16 (migration 37):** Email Integration, Web Forms, WhatsApp, RFQ, Budgeting and the Report builder; their entries below are history. ✅ = built. ⏸ = switched off for businesses (`NEXT_PUBLIC_ENABLE_PARKED_MODULES`), ❌ = removed. Government-filing modules are hidden (`NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`) and aren't connected to any government system. Current rules: `CLAUDE.md`; pending work: `REMAINING_TASKS.md`.

### 🔴 P1: Core Business Operations — ✅ COMPLETE

#### 🤝 CRM (High Priority)
- [x] **Contacts**: Individual & Company contacts with search ✅
- [x] **Companies**: Organization-level record management ✅
- [x] **Leads**: (Standardized: Pagination & Filtering) ✅
- [x] **Deals**: (Standardized: Pagination & Filtering) ✅
- [x] **Tasks & Activities**: TODOs for team (Prisma Model + CRUD + UI) ✅
- [x] **Notes & Communication Log**: Dedicated DB model + Timeline UI implemented ✅

#### 🏪 Retail / B2C
- [x] **Customer Types**: Individual vs Company split ✅
- [x] **Quick Contact Creation**: Optimized for retail checkout ✅
- [x] **Customer Groups**: Categorization (VIP, Wholesale, etc) ✅
- [x] **Customer Credit Limit**: Basic enforcement support ✅
- [x] **Customer Ledger**: Balance history and adjustment logs ✅

#### 🛒 Sales & Invoicing
- [x] **Products Catalog**: DB exists, UI exists, CRUD Actions live ✅
- [x] **Services Catalog**: Supported via ProductType ✅
- [x] **Quotations**: Full CRUD live, (Standardized: Pagination & Filtering) ✅ · list + detail, PDF, email, convert to invoice/order **(2026-11-29)**
- [x] **Sales Orders**: Full CRUD live, (Standardized: Pagination & Filtering) ✅ · list + detail, PDF, emailed confirmation, status steps, convert to invoice **(2026-11-29)**
- [x] **Invoicing**: FULL Indian Tax Invoice support ✅
- [x] **Payment Tracking**: Record partial/full payments (UI + Actions) ✅
- [x] **Invoice PDF Export**: Force-dynamic route — build-time error resolved ✅ **(2026-04-08)**

#### ⚖️ Tax & Compliance (Indian Focus)
- [x] **GST Split**: Automatic CGST, SGST, IGST logic ✅
- [x] **HSN/SAC**: Support for Item-level HSN codes & summary tables ✅
- [x] **GSTIN Validator**: Format check implemented ✅
- [x] **Tax Engine**: Centralized GST computation with multi-slab support ✅
- [x] **MSME / Udyam**: DB field exists and handled in PDF ✅

#### 🏦 Finance (Basic)
- [x] **Chart of Accounts**: Hierarchical ledger categorization ✅
- [x] **Accounts Receivable (AR)**: Track customer aging and outstanding debt ✅
- [x] **Accounts Payable (AP)**: Track bills and vendor payments (Full CRUD live) ✅
- [x] **Multi-Currency Support**: Exchange rates, conversions & global formatting ✅
- [x] **Financial Reports**: P&L, Revenue Trend, Cash Flow Summary live ✅

#### ⚙️ Admin & SaaS
- [x] **Multi-Tenant**: Supabase Auth + Prisma multi-tenancy ✅
- [x] **RBAC**: Admin/Staff/Viewer roles in auth layer ✅
- [x] **Company Settings**: Logo, Address, Bank details, Tax Groups live in `/settings` ✅
- [x] **Notification System**: In-app unread tracking, cross-module triggers, Dashboard UI ✅
- [x] **Import/Export**: Bulk CSV import for contacts/products ✅
- [x] **Super Admin Command Center**: Premium platform intelligence hub with `recharts` charts ✅ **(2026-04-08)**
- [x] **ERP-Wide UI Cleanup**: All hardcoded example placeholders removed ✅ **(2026-04-08)**
- [x] **Live Support**: Infrastructure live and functional ✅
- [x] **ERP-Wide Build Stability**: Resolved Prisma connection errors and React 19 purity issues ✅ **(2026-04-09)**

---

## 🎯 Priority Strategy (My Recommendation)

| Phase | Focus | Timeline | Goal |
|---|---|---|---|
| 🔴 **P1 — MVP Launch** | CRM + Sales + Invoicing + Tax (India) + Admin | Month 1-3 | Get first paying customers |
| 🟡 **P2 — Growth** | Inventory + Purchase + HR + More Tax + Rental | Month 4-6 | Full ERP capability |
| 🟢 **P3 — Scale** | Manufacturing + Advanced Features + Integrations | Month 7+ | Compete with Zoho/Odoo |

> **Why this order?** CRM + Sales + Invoicing is where businesses see *immediate value*. You can start selling with just P1 modules. Everything else adds depth.

---

## 🤝 CRM — Customer Relationship Management

- [x] **Contacts Management** 🔴 — People, phone, email, addresses, tags, customer ledger, communications & tasks ✅
- [x] **Company/Organization Management** 🔴 — 360-degree company hub (`/crm/companies/[id]`), linked contacts, linked deals, pipeline analytics, interactive tabs & direct creation links ✅ **(2026-09-14)**
- [x] **Lead Management** 🔴 — Capture, score, assign, convert leads to deals (`/crm/leads/[id]`) ✅
- [x] **Deals / Opportunities** 🔴 — Sales pipeline, interactive stage progression stepper, auto-calibrated probabilities, weighted forecast, linked tasks & communications, quote generator (`/crm/deals/[id]`) ✅ **(2026-09-14)**
- [x] **Tasks & Activities** 🔴 — Follow-ups, calls, meetings, reminders ✅
- [x] **Notes & Communication Log** 🔴 — Track all interactions per contact, lead & deal ✅
- [x] **Email Integration** 🟡 — ❌ deleted 2026-12-16
- [x] **Web Forms / Lead Capture** 🟡 — ❌ deleted 2026-12-16

---

## 🛒 Retail / Individual Customer Management

- [x] **Customer Types (B2B / B2C)** 🔴
- [x] **Quick Contact Creation** 🔴
- [x] **Customer Groups / Segments** 🔴
- [x] **Customer Credit Limit** 🔴
- [x] **Customer Ledger / Statement** 🔴 ✅
- [x] **Customer Portal** 🟡 ✅ (`/portal/[token]`) **(2026-09-12)**
- [x] ~~**Walk-in / POS Sales**~~ — ❌ removed 2026-11-12 (past sales stay as invoices)

---

## 💰 Sales & Commerce

- [x] **Products Catalog** 🔴
- [x] **Services Catalog** 🔴
- [x] **Quotations / Estimates** 🔴
- [x] **Sales Orders** 🔴
- [x] **Invoicing** 🔴
- [x] **Payment Tracking** 🔴 ✅
- [x] **Credit Notes / Refunds** 🟡 ✅ **(2026-09-12)**
- [x] **Price Lists** 🟡 ✅ (`/sales/price-lists`) **(2026-09-12)**

---

## 📦 Purchase & Procurement

- [x] **Vendor / Supplier Management** 🟡 ✅ **(2026-09-10)**
- [x] **Purchase Orders** 🟡 ✅ **(2026-09-10)**
- [x] **Bills / Vendor Invoices** 🟡 ✅ **(2026-09-10)**
- [x] **Purchase Receipts** 🟡 ✅ **(2026-09-10)**
- [x] ❌ *Deleted 2026-12-16:* **Request for Quotation (RFQ)** 🟢 — Multi-vendor tender solicitation, side-by-side bid comparison matrix, line-level pricing & variance analysis, printable tender slips, and 1-click Purchase Order awarding (`/purchase/rfq`) ✅ **(2026-09-17)** (ALL PURCHASE & PROCUREMENT COMPLETE 📦)

---

## 🏭 Inventory & Warehouse

- [x] **Stock Management** 🟡 ✅ **(2026-09-10)**
- [x] **Barcode / QR Code Support** 🟡 ✅ **(2026-09-12)**
- [x] **Stock Adjustments** 🟡 ✅ **(2026-09-10)**
- [x] **Warehouse Management** 🟢 ✅ **(2026-09-10)**
- [x] **Stock Transfers** 🟢 ✅ **(2026-09-10)**
- [x] **Batch & Serial Number Tracking** 🟢 — Production lots, manufacturing & expiration dates, shelf-life watchdog & quarantine recalls, single/range serial generation, barcode preview, and universal provenance investigator (`/inventory?tab=batch-serial`, `/app/actions/batch-serial.ts`) ✅ **(2026-09-17)** (ALL INVENTORY & WAREHOUSE COMPLETE 🏭)

---

## 📊 Finance & Accounting

- [x] **Chart of Accounts** 🔴 ✅
- [x] **Accounts Receivable (AR)** 🔴 ✅
- [x] **Accounts Payable (AP)** 🔴 ✅
- [x] **Multi-Currency Support** 🔴 ✅
- [x] **Financial Reports** 🔴 ✅
- [x] **General Ledger** 🟡 ✅ (`/finance/expenses`)
- [x] **Bank Reconciliation** 🟡 ✅ (`/finance/bank-reconciliation`) — ⏸ switched off 2026-11-12
- [x] **Expense Management** 🟡 ✅ (`/finance/expenses`)
- [x] **Transaction locking** 🟢 — lock the books up to a day; admins reopen with a reason (`/finance/lock`, Phase 6 Step 1) ✅ **(2026-12-02)**
- [x] **Vendor credits** 🟢 — supplier credits used on bills or refunded, in the ledger and reports (`/finance/vendor-credits`, Phase 6 Step 2) ✅ **(2026-12-02)**
- [x] **Recurring bills and expenses** 🟢 — drafts on each run day for someone to check (`/finance/recurring`, Phase 6 Step 3) ✅ **(2026-12-02)**
- [ ] **Timesheets**, **bank reconciliation (rebuild)** — Phase 6 Steps 2–6 (`PHASE6_PLAN.md`)
- [x] ❌ *Deleted 2026-12-16:* **Budgeting** 🟢 — Departmental/cost-center budget planning, fiscal year targets, line-item expense caps, dynamic GL actuals aggregation, variance analysis (favorable vs unfavorable), spend threshold watchdog, and CSV reporting (`/finance/budgets`, `/app/actions/finance/budgets.ts`) ✅ **(2026-09-17)** (ALL FINANCE & ACCOUNTING COMPLETE 📊)

---

## 🌍 Multi-Country Tax & Compliance

### 🇮🇳 India (P1 — Your Home Market)
- [x] **GST (CGST + SGST + IGST)** 🔴
- [x] **HSN / SAC Codes** 🔴
- [x] **GSTIN Validation** 🔴
- [x] **Place of Supply Rules** 🔴
- [x] **MSME / Udyam Display** 🔴
- [x] **TDS (Tax Deducted at Source)** 🟡 ✅
- [x] **E-Way Bill Integration** 🟡 ✅
- [x] **GST Returns Data (GSTR-1, GSTR-3B)** 🟡 ✅ (ALL INDIA TAX P1/P2 COMPLETE 🇮🇳)

### 🇦🇪 UAE (P2)
- [x] **VAT (5%)** 🟡 ✅
- [x] **TRN (Tax Registration Number)** 🟡 ✅
- [x] **VAT Return Data** 🟢 ✅
- [x] **Reverse Charge Mechanism** 🟢 ✅ (ALL UAE TAX P2 COMPLETE 🇦🇪)

### 🇸🇦 Saudi Arabia (P2)
- [x] **VAT (15%)** 🟡 ✅
- [x] **ZATCA E-Invoicing (Fatoora)** 🟡 ✅
- [x] **QR Code on Invoices** 🟡 ✅
- [x] **Zakat Calculation** 🟢 ✅ (ALL KSA TAX & ZATCA P2 COMPLETE 🇸🇦)

### 🇦🇺 Australia (P2)
- [x] **GST (10%)** 🟡 ✅
- [x] **ABN (Australian Business Number) Validation** 🟡 ✅
- [x] **BAS (Business Activity Statement) Engine** 🟡 ✅
- [x] **PAYG Withholding & Tax Invoices** 🟢 ✅ (ALL AUSTRALIA TAX P2 COMPLETE 🇦🇺)

### 🇬🇧 United Kingdom (P2)
- [x] **VAT (20% Standard, 5% Reduced, 0% Zero)** 🟡 ✅
- [x] **VRN (VAT Registration Number) Validation** 🟡 ✅
- [x] **Making Tax Digital (MTD) 9-Box Return** 🟡 ✅
- [x] **HMRC MTD JSON & CSV Export** 🟢 ✅ (ALL UK TAX P2 COMPLETE 🇬🇧)

### 🇺🇸 United States (P3)
- [x] **Sales Tax (State-wise)** 🟢 ✅ **(2026-09-18)**
- [x] **Tax Exemption Certificates** 🟢 ✅ **(2026-09-18)**
- [x] **1099 Reporting** 🟢 ✅ **(2026-09-18)**
- [x] **Multi-State Tax Rules** 🟢 ✅ (ALL USA TAX P3 COMPLETE 🇺🇸)

### 🌐 General Tax Features
- [x] **Configurable Tax Engine** 🔴
- [x] **Tax Groups** 🔴
- [x] **Tax Exemptions** 🟡 — Statutory zero-rated supply (SEZ, Export, Govt, NGO, Reseller), certificate tracking on Contacts & Invoices, line-level exemption, dynamic statutory notice injection on PDF & web ✅ **(2026-09-14)**
- [x] **Tax Reports** 🟡 ✅ (`/finance/reports`, regional tax return data) **(2026-09-12)**
- [ ] **Withholding Tax** 🟢

---

## 🧾 Invoice Design & Features

- [x] **Tax Invoice** 🔴
- [x] **Company Header** 🔴
- [x] **Bill To / Ship To** 🔴
- [x] **HSN/SAC Column** 🔴
- [x] **Split Tax Columns** 🔴
- [x] **HSN/SAC Summary Table** 🔴
- [x] **Total In Words** 🔴
- [x] **Payment Bank Details** 🔴
- [x] **Invoice Numbering** 🔴
- [x] **PDF Generation** 🔴
- [x] **Email Invoice** 🔴
- [x] **Terms & Conditions** 🟡 ✅ **(2026-09-12)**
- [x] **Authorized Signature** 🟡 ✅ **(2026-09-12)**
- [x] **Declaration / Notes** 🟡 ✅ **(2026-09-12)**
- [x] **Proforma Invoice** 🟡 ✅ **(2026-09-12)**
- [x] **Credit Note / Debit Note** 🟡 ✅ **(2026-09-12)**
- [x] **Recurring Invoices** 🟡 ✅ (`/sales/invoices/recurring`)
- [x] **Delivery Challan** 🟢 — Rule 55 CGST Rules compliance, multi-purpose dispatch tracking, multi-copy printable slips (Consignee/Transporter/Consignor), and 1-click Tax Invoice conversion (`/sales/delivery-challans`) ✅ **(2026-09-14)**
- [x] **Multi-Template Support** 🟢 — 5 professional design presets (Modern Executive, Classic Corporate, Swiss Minimalist, Compact/POS Thermal, Creative Bold), live Template Studio dialog, per-invoice & org defaults, web print styles, and multi-template PDF generation (`/sales/invoices/templates`) ✅ **(2026-09-17)** (ALL INVOICE FEATURES COMPLETE 📄)

---

## 👥 HR & People

- [x] **Employee Directory** 🟡 ✅ **(2026-09-10)**
- [x] **Attendance Tracking** 🟡 ✅ **(2026-09-10)**
- [x] **Payroll Processing** 🟢 — Salary structures, allowances, statutory deductions (PF, ESI, PT, TDS), attendance sync, monthly pay runs, and printable payslip slips (`/hr?tab=payroll` & `/hr/payroll`) ✅ **(2026-09-14)**
- [x] **Employee lifecycle** 🟢 — employee page, files, letter templates and issued letters (also offer letters to candidates), salary revisions (payroll pays the salary in force), onboarding and offboarding checklists, exits with exit interview, letter requests (`/hr/employees/[id]`, `/hr/onboarding`, `/hr/exits`, `/hr/letter-requests`; Phase 5) ✅ **(2026-12-02)**
- [x] **Recruitment / Hiring** 🟢 — Applicant Tracking System (ATS), job requisition publishing (`JOB-YYYY-XXX`), visual candidate pipeline (Kanban & Table), multi-round interview scheduling with video links & scorecards, and 1-click hire conversion to Employee Directory (`/hr?tab=recruitment` & `/hr/recruitment`) ✅ **(2026-09-14)**
- [x] **Employee Self-Service Portal** 🟢 — Personal profile hub, manager perspective switcher, live IST clock-in/out desk, leave quota trackers (Casual, Sick, Annual) with leave application modal, payslip breakdown with printable view, and deliverables task management (`/hr/portal`, `/app/actions/hr/portal.ts`) ✅ **(2026-09-17)**
- [x] **Performance Reviews** 🟢 — 360 appraisal cycles, employee self-reviews, manager evaluation scorecards, competency scoring radar, and promotion recommendations (`/hr/performance`, `/app/actions/hr/performance.ts`) ✅ **(2026-09-17)**
- [x] **Training & Development** 🟢 — Corporate training catalog, delivery modes (Online/Classroom/Hybrid), capacity management, employee enrollments, scoring, and certificate issuance (`/hr/performance`, `/app/actions/hr/performance.ts`) ✅ **(2026-09-17)** (ALL HR & PEOPLE MODULES COMPLETE 👥)

---

## 📁 Project Management

- [x] **Projects** 🟡 ✅ **(2026-09-10)**
- [x] **Tasks & Subtasks** 🟡 ✅ **(2026-09-10)**
- [x] **Time Tracking** 🟡 ✅ **(2026-09-10)**
- [x] **Milestones & Deadlines** 🟢 ✅ **(2026-09-10)**
- [x] **Gantt Charts** 🟢 — Interactive day/week/month zoom timeline, milestone diamond markers, critical path analysis, quick reschedule modal, and CSV export (`/projects?tab=gantt`) ✅ **(2026-09-17)** (ALL PROJECT MANAGEMENT MODULES COMPLETE 📁)
- [x] **Project Billing** 🟢 ✅ **(2026-09-10)**

---

## 🏠 Rental Management

- [x] **Asset Management** 🟡 ✅ **(2026-09-12)**
- [x] **Rental invoices** (replaced rental agreements 2026-12-08: units, returns, deposits, rental customers) 🟡 ✅
- [x] **Rental Invoicing** 🟡 ✅ **(2026-09-12)**
- [x] **Rental Scheduling** 🟢 ✅ **(2026-09-12)**
- [x] **Returns & Damage Tracking** 🟢 ✅ **(2026-09-12)**

---

## 🔧 Manufacturing (Optional)

- [x] **Bill of Materials (BOM)** 🟢 — Multi-level component formulas, scrap allowance %, labor & machine overhead computation, batch unit costs (`/manufacturing?tab=boms`) ✅ **(2026-09-14)**
- [x] **Work Orders** 🟢 — Shop floor production execution (`PLANNED` ➔ `CONFIRMED` ➔ `IN_PROGRESS` ➔ `QUALITY_CHECK` ➔ `COMPLETED`), priority scheduling, automated source warehouse component deduction & target warehouse finished good addition (`/manufacturing?tab=work-orders`) ✅ **(2026-09-14)**
- [x] **Quality Control** 🟢 — Inspection checkpoints, criteria parameters, pass/fail/conditional verdicts with lot tracing (`/manufacturing?tab=qc`) ✅ **(2026-09-14)**
- [x] **Raw Material Planning** 🟢 — Stock shortage evaluation, warehouse-aware component availability checking prior to production dispatch ✅ **(2026-09-14)**

---

## 📈 Reports & Analytics

- [x] **Dashboard** 🔴 — KPI metrics, charts, KPIs including SaaS Command Center ✅
- [x] **Sales Reports** 🔴 ✅
- [x] **Financial Reports** 🔴 ✅
- [x] **Export (PDF/Excel/CSV)** 🔴 ✅
- [x] **Inventory Reports** 🟡 — Stock Valuation (Cost basis vs Retail value, Gross margin yields), Turnover & Movement Velocity analysis, Multi-Depot Distribution matrix, CSV & print exports (`/inventory?tab=reports`) ✅ **(2026-09-14)**
- [x] **HR Reports** 🟢 — Workforce headcount distribution, department salaries, compensation breakdown (`/reports/builder` with `HR_WORKFORCE` dataset, `/hr`) ✅ **(2026-09-17)**
- [x] **Custom Report Builder** 🟢 — Multi-dataset ad-hoc report studio across Sales, Inventory, Bills, Expenses, Workforce, and Projects with additive filter builder, group-by aggregations (SUM/AVG/COUNT/MIN/MAX), Recharts visualizations (Bar, Line, Area, Pie), column totals footer, 1-click PapaParse CSV download, print view, and persistent templates (`/reports/builder`, `/app/actions/reports/builder.ts`, `custom_reports` table) ✅ **(2026-09-17)** (ALL REPORTS & ANALYTICS COMPLETE 📈)

---

## ⚙️ Administration & Settings

- [x] **Multi-Tenant Management** 🔴
- [x] **User Roles & Permissions** 🔴
- [x] **Company Settings** 🔴 ✅
- [x] **Notification System** 🔴 ✅
- [x] **Audit Logs** 🟡 (expand `AdminAuditLog` with `EMAIL_TEMPLATE_UPDATE`, `EMAIL_TEMPLATE_RESET`, `EMAIL_TEMPLATE_TEST_DISPATCH`) ✅ **(2026-09-12)**
- [x] **Email Templates** 🟡 (`/admin/email-templates`) ✅ **(2026-09-12)**
- [x] **Platform System Settings & Broadcast Engine** 🟡 — Emergency maintenance lockdown, self-serve registration gate, and live real-time announcement broadcast strip for all tenant dashboards (`/admin/settings`) ✅ **(2026-09-15)**
- [x] **Global Cross-Tenant User Directory** 🟡 — Comprehensive platform accounts ledger, real-time cross-tenant search, role management, and account activation/suspension controls (`/admin/users`) ✅ **(2026-09-15)**
- [x] **Multi-Region Cloud Mesh & Edge Telemetry** 🟡 — Live jurisdiction tenant distribution, distributed cloud edge clusters (`BOM1`, `DXB1`, `RUH1`, `IAD1`, `LHR1`, `SYD1`), latency metrics, and statutory tax engines (`/admin/regions`) ✅ **(2026-09-15)**
- [x] **Workflow Automation** 🟢 — Visual trigger-condition-action business rule studio across Sales, CRM, Inventory, Finance, HR, and Support, with prebuilt enterprise automation recipes, audit execution logging, active/pause toggles, and live rule simulator (`/settings/workflows`, `/app/actions/settings/workflows.ts`, `workflow_rules` & `workflow_executions` tables) ✅ **(2026-09-18)**
- [ ] **API Access** 🟢
- [x] **Webhooks** 🟢 ✅ (Razorpay `/api/webhooks/razorpay`) — Stripe removed 2026-11-13
- [ ] **White Labeling** 🟢

---

## 💳 SaaS Subscription & Billing (SaaS Platform) ✅

- [x] **Subscription Plans**: Free, Basic, Pro, Enterprise tiers ✅
- [x] **Razorpay Integration**: Payment processing ✅
- [x] **Trial Management**: 15-day PRO trial infrastructure ✅
- [x] **Super Admin Command Center**: Platform intelligence hub with recharts and 6-node quick action operations (`/admin/dashboard`) ✅ **(2026-09-15)**
- [x] **Live Support Chat**: Real-time tenant support ✅
- [x] **Tenant Management CRUD** (`/admin/tenants`, `/admin/tenants/[id]`, `/admin/tenants/new`) ✅ **(2026-09-10)**
- [x] **Support Ticket Orchestration** from Command Center (`/admin/support`, `/admin/support/[id]`) with fixed routing ✅ **(2026-09-15)**
- [x] **Platform Security & Governance** (`/admin/security`) — Rate limiting, IP firewall, 2FA, idle timeout, login lockout, audit feed ✅ **(2026-09-10; enforced 2026-11-13)**
- [x] **Plan Upgrade & Downgrade Engine**: Real-time proration math (used days, unused credit, net payable), scheduled downgrades at cycle end, and audit logging ✅ **(2026-09-12)**
- [x] **Platform Subscriptions & MRR Ledger** (`/admin/subscriptions`): Live revenue metrics (MRR/ARR), plan tier distributions, tenant trial expiration tracking, and issued B2B invoice ledger ✅ **(2026-09-15)**
- [x] **Platform Subscription Invoicing & Printable Slips**: Automated B2B tax receipts (`SAAS-INV-YYYY-XXXX`), regional tax splits (IN 18%, GB 20%, AE 5%, SA 15%, AU 10%, US 0%), and instant printable HTML receipt modal ✅ **(2026-09-12)**
- [x] **Tenant Billing Studio**: Monthly vs Annual frequency switcher (20% discount badge), 4-tier cards with current status, proration quote modal, and receipts ledger ✅ **(2026-09-12)**

---

## 🧩 Integrations (Future)

- [x] ~~**Stripe / PayPal Payment Gateway Suite**~~ — ❌ removed 2026-11-13; Razorpay is the only gateway (plan billing). Customers can't pay invoices online.
- [ ] **Twilio (SMS)** 🟢
- [ ] **Tally / QuickBooks** 🟢
- [ ] **Google Workspace** 🟢
- [ ] **Microsoft 365** 🟢
- [ ] **Zapier / Make** 🟢
- [ ] **Shopify / WooCommerce** 🟢

---

## 📊 Summary Count

| Priority | Modules | What's Included |
|---|---|---|
| 🔴 **P1 — MVP** | ~47 modules | CRM, Sales, Invoicing, India GST, Dashboard, Admin, SaaS Command Center, Multi-Currency |
| 🟡 **P2 — Growth** | ~40 modules | Purchase, Inventory, HR basics, UAE/KSA Tax, Rental, Projects |
| 🟢 **P3 — Scale** | ~33 modules | Manufacturing, USA Tax, Advanced Features, Integrations |
| **TOTAL** | **~120 modules** | **Full ERP/CRM Suite** |

---

> ✏️ **Review these priorities and let me know if you want to move any modules between phases!**
