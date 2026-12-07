# 🚀 Remaining Tasks Tracker
*(Auto-updated — pending modules only)*

> **Last Updated:** 2026-12-07 | Testing on genesoftdev.vercel.app, not live yet. **Start with "Open items" at the bottom.**
>
> The ✅ entries below were written in September 2026 when each module was first built. Several overstate what shipped: the government-filing modules (GST returns, e-way bills, TDS, UAE VAT 201, KSA ZATCA phase 2, UK MTD, Australia BAS) only prepare figures and files, aren't connected to any government system, and are hidden behind `NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES`; "official/NIC-compliant/statutory" means "follows the published format", not certified. Stripe/PayPal invoice checkout and portal online payment aren't live. See "Known Gaps" and "Open items".

---

## ✅ P1 — MVP Launch (ALL COMPLETE)

All P1 tasks have been completed as of 2026-04-08. Key completions this session:
- [x] ERP-Wide UI Cleanup — removed all hardcoded example data from form placeholders ✅
- [x] Production Build Fix — `export const dynamic = "force-dynamic"` on invoice PDF route ✅
- [x] SaaS Super Admin Command Center — KPI cards, Charts, Health Monitor, Incident Feed ✅
- [x] `recharts` installed and integrated ✅

---

## 🟡 P2 — Growth (ALL COMPLETE ✅)

### 🔴 Immediate Next Steps (SaaS Admin)
- [x] **Tenant Management CRUD Page** (`/admin/tenants`, `/admin/tenants/[id]`, `/admin/tenants/new`) ✅
- [x] **Support Ticket Orchestration** (`/admin/support`, `/admin/support/[id]`) ✅
- [x] **AdminAuditLog Expansion** — Track granular platform-level governance actions ✅
- [x] **Platform Security Page** (`/admin/security`) — Rate limits, blocked IPs, 2FA enforcement ✅

### 🟡 Completed P2 Core Operations (Inventory, Purchase, HR, Projects, Rental, Sales, Finance & CRM)
- [x] **Inventory: Stock Management & Multi-Warehouse Control** (`/inventory`) — Multi-depots, SKU tracking, atomic stock adjustments, transfers, reorder alerts, transaction audit ledger ✅ **(2026-09-10)**
- [x] **Purchase: Vendor Management & Purchase Orders** (`/purchase`) — Supplier directory, PO lifecycle, multi-facility goods intake, AP bill conversion ✅ **(2026-09-10)**
- [x] **HR: Employee Directory, Attendance & Leaves** (`/hr`) — Employee directory, departmental structuring, daily attendance tracking, leave workflows ✅ **(2026-09-10)**
- [x] **Projects: Agile Delivery, Kanban Boards, Milestones & Timesheets** (`/projects`) — 5-stage Kanban board, milestone deliverable checklists, HR resource allocation, billable timesheets ✅ **(2026-09-10)**
- [x] **Rental: Rental Management & Asset Leasing** (`/sales/rental`) — Multi-asset catalog, lease agreements, checkouts, returns & damage inspections, and sales invoicing ✅ **(2026-09-12)**
- [x] **Sales: Credit Notes & Refunds** (`/sales/credit-notes`) — Customer refunds, returns against invoices, credit memo ledger, inventory restock ✅ **(2026-09-12)**
- [x] **Finance: Expense Management & General Ledger** (`/finance/expenses`) — Operational business expenses, employee reimbursement claims, double-entry journal vouchers (`JE-YYYY-XXXX`), and Account T-Ledgers ✅ **(2026-09-12)**
- [x] **Sales: Price Lists & Customer Tier Pricing** (`/sales/price-lists`) — Wholesale/retail rate cards, volume discount breaks, and interactive price resolution simulator ✅ **(2026-09-12)**
- [x] **Finance: Bank Reconciliation** (`/finance/bank-reconciliation`) — Multi-bank accounts, statement batch imports, rule-based auto-matching engine, split-screen match desk, and discrepancy diagnostics ✅ **(2026-09-12)** **Switched off 2026-11-12; rebuilt and back on 2026-12-02 (Phase 6 Step 6).**
- [x] **Invoice Features: Recurring Invoices** (`/sales/invoices/recurring`) — Automated subscription retainers, cyclical schedules, next run countdowns, and instant invoice generation ✅ **(2026-09-12)**
- [x] **CRM: Email Integration** (`/crm/emails`) — Connect corporate IMAP/SMTP mailboxes, email thread synchronization, CRM entity linking, and merge-tag templates ✅ **(2026-09-12)** **Switched off 2026-11-12; rebuilt and back on 2026-12-02 (Phase 6 Step 6).**
- [x] **CRM: Web Forms & Lead Capture** (`/crm/forms`) — Embeddable lead intake forms, public CORS intake API route (`/api/forms/[id]/submit`), honeypot spam protection, standalone public view (`/forms/[code]`), and Form Studio visual builder ✅ **(2026-09-12)** **Switched off 2026-11-12; rebuilt and back on 2026-12-02 (Phase 6 Step 6).**
- [x] **Retail: Customer Portal** (`/portal/[token]`) — Token-authenticated self-service account center with 5-tab UI (Overview, Invoices, Payments, Statement, Support), PortalTicket system, invoice PDF download API, and admin portal management ✅ **(2026-09-12)**
- [x] ~~**Retail: Walk-in / POS Sales** (`/sales/pos`)~~ **Removed 2026-11-12.** — Full-screen POS terminal with product grid, cart, session management, quick walk-in customer creation, multi-payment (Cash/Card/UPI), auto-invoice generation ✅ **(2026-09-12)**
- [x] **Invoice Features: Terms & Conditions, Authorized Signature, Statutory Declaration & Proforma Invoices** (`/sales/invoices`) — Configurable legal clauses with presets, digital signatory stamp & designation, statutory Indian GST declaration, proforma numbering (`PI-YYYY-YY-XXXX`), 1-click Convert to Tax Invoice, and dual-mode PDF rendering ✅ **(2026-09-12)**

- [x] **Inventory: Barcode / QR Code Support** (`/inventory`) — Vector SVG Code-128 & QR engine, printable A4/thermal sticker sheet studio with `@media print`, interactive camera & wedge scanner desk with sound and instant stock adjustment ✅ **(2026-09-12)**
- [x] **Tax (India): TDS (Tax Deducted at Source)** (`/finance/tds`) — Pure TS calculation engine (194C, 194J, 194I, 194H, 194Q, 194A), Section 206AA 20% penalty enforcement, PAN & TAN validation, Challan 281 deposit recording, Form 26Q quarterly export, Form 16A certificate preview, and Vendor Bill withholding integration ✅ **(2026-09-12)**
- [x] **Tax (India): E-Way Bill Integration** (`/sales/eway-bills`) — Statutory Rule 138 CGST engine, 12-digit EWB generation, Part-A & Part-B generation, distance-to-validity calculator (CBIC Notif 94/2020), 24h statutory cancellation enforcement, in-transit vehicle updater, Form EWB-01 printable slip with QR code, and NIC-compliant bulk upload JSON schema ✅ **(2026-09-12)**
- [x] **Tax (India): GST Returns Data (GSTR-1, GSTR-3B)** (`/finance/gst-returns` & `/finance/reports`) — Pure TS statutory GST returns engine, Table 4 (B2B), Table 5 (B2CL), Table 7 (B2CS), Table 6 (EXP), Table 9B (CDNR), Table 12 (HSN Summary), Table 13 (Docs Issued), GSTR-3B Table 3.1, Table 4 Eligible ITC from vendor bills, Rule 88A tax set-off matrix, Form GSTR-3B printable slip, and official GST portal offline tool JSON & CSV exports ✅ **(2026-09-12)**
- [x] **Tax (UAE): VAT (5%), TRN Validation, Form VAT201 & Reverse Charge Mechanism (RCM)** (`/finance/vat-uae`) — Pure TS statutory UAE VAT engine (Federal Decree-Law No. (8) of 2017), 15-digit TRN validation (`^100\d{12}$`), The 7 Emirates supply apportionment (Abu Dhabi 1a, Dubai 1b, Sharjah 1c, Ajman 1d, UAQ 1e, RAK 1f, Fujairah 1g), Article 48 RCM output/input balancing, zero-rated exports (0%), exempt supplies, quarterly filing calendar (28th day deadline), Form VAT201 printable declaration slip, and official FTA EmaraTax JSON & CSV exporters ✅ **(2026-09-12)**
- [x] **Tax (Saudi Arabia / KSA): VAT (15%), ZATCA E-Invoicing (Fatoora Phase 1 & 2), QR Code & Zakat** (`/finance/vat-ksa`) — Pure TS statutory KSA VAT engine (Royal Order A/638, ZATCA Res. 19804 & Res. 2216), 15-digit ZATCA VAT number validation (`^3\d{13}3$`), UTF-8 TLV Base64 QR code encoding & decoding (Tags 1–5), official ZATCA UBL 2.1 e-invoicing XML generation (Standard B2B vs Simplified B2C), quarterly KSA VAT return compiler (15% Sales, Exports 0%, Purchases 15%, Imports), bilingual printable Tax Invoice slip, and statutory Zakat Base & liability calculation engine (2.5% Hijri / 2.5775% Gregorian) ✅ **(2026-09-12)**
- [x] **Tax (Australia): GST (10%), ABN Validation & Business Activity Statement (BAS)** (`/finance/tax-australia`) — Pure TS statutory ATO GST engine, 11-digit ABN validation with official ATO Modulus 89 algorithm (`[10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19]`), Australian FY (1 July – 30 June) with quarterly deadlines (Q2 extended to 28 Feb), official BAS Form calculation (G1, G2, G3, G4, G10, G11, 1A, 1B, 9), PAYG Option 4 withholding (W1, W2, 8A), ATO JSON & CSV exporters, and printable Australian Tax Invoice ✅ **(2026-09-12)**
- [x] **Tax (United Kingdom): VAT (20%), VRN Validation & Making Tax Digital (MTD) 9-Box Return** (`/finance/vat-uk`) — Pure TS statutory HMRC VAT engine (VATA 1994), Standard 20%, Reduced 5%, and Zero-rate 0%, 9-digit VRN validation with official HMRC Modulus 97 algorithm, HMRC MTD 9-Box Return compiler (Box 1 to Box 9), EU dispatch & acquisition reverse charge, HMRC MTD API JSON and CSV exporters, and printable HMRC Return Certificate ✅ **(2026-09-12)**
- [x] **Admin: System Email Templates & Audit Logging** (`/admin/email-templates`) — Pure TS transactional template engine (6 core presets: Invoice Sent, Payment Receipt, Welcome Onboarding, Payment Overdue Dunning, Support Ticket Update, Credit Note Issued), dynamic merge tag interpolation (`{{tag}}`), responsive HTML boilerplate with mobile/desktop live preview, test email dispatch (Resend API + simulated fallback), factory default reset, and expanded `AdminAuditLog` governance tracking ✅ **(2026-09-12)**
- [x] **SaaS: Plan Upgrade/Downgrade, Subscription Lifecycle & Platform Invoicing** (`/settings` & `/admin/tenants/[id]`) — 4-tier matrix (`FREE`, `BASIC`, `PRO`, `ENTERPRISE`), multi-region pricing (INR, USD, GBP, AED, SAR, AUD), Monthly vs Annual switcher (20% discount), real-time proration mathematics (used days, unused credit, target plan charge, net payable today), downgrade scheduling at cycle end, automated platform B2B invoices (`SAAS-INV-YYYY-XXXX`) with regional tax splits (IN 18%, GB 20%, AE 5%, SA 15%, AU 10%, US 0%), printable receipt slip modal, and Super Admin manual invoice generator ✅ **(2026-09-12)**
- [x] **Integrations: WhatsApp Business API** (`/crm/whatsapp`) — Meta Graph API v20.0 client, E.164 phone normalizer (IN, US, UK, AE, SA, AU), 7 statutory templates (Invoice, Receipt, Dunning, Order, Support, Welcome, Custom), 1-click wa.me direct links, webhook event verification and receiver (`/api/webhooks/whatsapp`), WhatsApp Studio 4-KPI dashboard & live conversational bubble chat, and 1-click Invoice modal dispatch (`/sales/invoices/[id]`) ✅ **(2026-09-12)** **Switched off 2026-11-12; rebuilt and back on 2026-12-02 (Phase 6 Step 6).**
- [x] **Integrations: Stripe & PayPal Multi-Currency Payment Gateway Suite** (`/settings`, `/portal/[token]`, `/api/webhooks/stripe`, `/api/webhooks/paypal`, `/sales/invoices/[id]`) — Multi-currency subunit normalization (cents, fils, paise, zero-decimal currencies), Stripe Checkout Session compiler, PayPal Orders v2 API compiler, tenant payment gateway settings & credentials management, test connection verification, customer portal "Pay Online" modal dialog with instant balance settlement, invoice view payment link generator, and real-time webhook receivers (`/api/webhooks/stripe`, `/api/webhooks/paypal`) with automated ledger and invoice status transitions ✅ **(2026-09-13)**
- [x] **Tax: Tax Exemptions Suite** (`/sales/invoices`, `/crm/contacts`, `/lib/gst-engine.ts`, `/lib/pdf/TaxInvoice.tsx`) — Pure TS statutory tax exemption engine supporting 8 official categories (SEZ unit/developer, LUT export, government bodies, charitable trusts, reseller certificates, diplomatic missions, basic agricultural produce, and general statutory notifications), customer & invoice certificate tracking, auto-zeroing GST/VAT with exempt subtotal tracking, line-item level selective exemption, and dynamic statutory notice injection on web views and printable PDF invoices ✅ **(2026-09-14)**
- [x] **Inventory: Inventory Reports Studio** (`/inventory?tab=reports`, `/app/actions/inventory.ts`) — Dedicated 6th studio tab in Inventory featuring real-time financial asset accounting: Total Asset Cost Value, Retail Market Value, Potential Gross Profit & Margin Yield, Deficit/Reorder SKUs, Stock Valuation Matrix with category and status filtering, Stock Turnover & Movement Velocity classification (Fast Moving, Moderate, Slow Moving, Dead Stock), Multi-Depot Distribution cross-tabulation matrix, time-range analysis (30d, 90d, 365d, all-time), and 1-click PapaParse CSV & Print exports ✅ **(2026-09-14)**

### CRM (ALL P2 MODULES COMPLETE ✅)
- [x] CRM: Email Integration (`/crm/emails`) ✅ **(2026-09-12)** **Switched off 2026-11-12; rebuilt and back on 2026-12-02 (Phase 6 Step 6).**
- [x] CRM: Web Forms / Lead Capture (`/crm/forms`) ✅ **(2026-09-12)** **Switched off 2026-11-12; rebuilt and back on 2026-12-02 (Phase 6 Step 6).**

### Retail (ALL P2 MODULES COMPLETE ✅)
- [x] Retail: Customer Portal (`/portal/[token]`) ✅ **(2026-09-12)**
- [x] Retail: Walk-in / POS Sales (`/sales/pos`) — built 2026-09-12, **removed 2026-11-12**

### Sales
- [x] Sales: Credit Notes / Refunds (`/sales/credit-notes`) ✅ **(2026-09-12)**
- [x] Sales: Price Lists (`/sales/price-lists`) ✅ **(2026-09-12)**

### Purchase
- [x] Purchase: Vendor / Supplier Management (`/purchase`) ✅ **(2026-09-10)**
- [x] Purchase: Purchase Orders (`/purchase`) ✅ **(2026-09-10)**
- [x] Purchase: Bills / Vendor Invoices (AP Integration `/finance/bills`) ✅ **(2026-09-10)**
- [x] Purchase: Purchase Receipts (Warehouse Intake `/inventory`) ✅ **(2026-09-10)**

### Inventory (ALL P2 MODULES COMPLETE ✅)
- [x] Inventory: Stock Management ✅ **(2026-09-10)**
- [x] Inventory: Barcode / QR Code Support ✅ **(2026-09-12)**
- [x] Inventory: Stock Adjustments & Transfers ✅ **(2026-09-10)**

### Finance
- [x] Finance: General Ledger (`/finance/expenses`) ✅ **(2026-09-12)**
- [x] Finance: Bank Reconciliation (`/finance/bank-reconciliation`) ✅ **(2026-09-12)** **Switched off 2026-11-12; rebuilt and back on 2026-12-02 (Phase 6 Step 6).**
- [x] Finance: Expense Management (`/finance/expenses`) ✅ **(2026-09-12)**

### Tax (ALL P1/P2 REGIONAL TAX MODULES COMPLETE ✅)
- [x] Tax (India): TDS (`/finance/tds`) ✅ **(2026-09-12)**
- [x] Tax (India): E-Way Bill Integration (`/sales/eway-bills`) ✅ **(2026-09-12)**
- [x] Tax (India): GST Returns Data (`/finance/gst-returns`) ✅ **(2026-09-12)** (ALL INDIA TAX P1/P2 COMPLETE 🇮🇳)
- [x] Tax (UAE): VAT (5%), TRN Validation, Form VAT201, Reverse Charge (`/finance/vat-uae`) ✅ **(2026-09-12)** (ALL UAE TAX COMPLETE 🇦🇪)
- [x] Tax (KSA): VAT (15%), ZATCA Fatoora E-Invoicing, TLV QR Code, Zakat (`/finance/vat-ksa`) ✅ **(2026-09-12)** (ALL KSA TAX COMPLETE 🇸🇦)
- [x] Tax (Australia): GST (10%), ABN Modulus 89, BAS Form, PAYG (`/finance/tax-australia`) ✅ **(2026-09-12)** (ALL AUSTRALIA TAX COMPLETE 🇦🇺)
- [x] Tax (UK): VAT (20%), VRN Modulus 97, MTD 9-Box Return (`/finance/vat-uk`) ✅ **(2026-09-12)** (ALL UK TAX COMPLETE 🇬🇧)

### Invoice Features (ALL P2 MODULES COMPLETE ✅)
- [x] Invoice Features: Terms & Conditions ✅ **(2026-09-12)**
- [x] Invoice Features: Authorized Signature ✅ **(2026-09-12)**
- [x] Invoice Features: Declaration / Notes ✅ **(2026-09-12)**
- [x] Invoice Features: Proforma Invoice (`/sales/invoices`) ✅ **(2026-09-12)**
- [x] Invoice Features: Credit/Debit Note (`/sales/credit-notes`) ✅ **(2026-09-12)**
- [x] Invoice Features: Recurring Invoices (`/sales/invoices/recurring`) ✅ **(2026-09-12)**

### HR (ALL P2 MODULES COMPLETE ✅)
- [x] HR: Employee Directory (`/hr`) ✅ **(2026-09-10)**
- [x] HR: Attendance Tracking (`/hr`) ✅ **(2026-09-10)**
- [x] HR: Leave Management (`/hr`) ✅ **(2026-09-10)**

### Projects (ALL P2 MODULES COMPLETE ✅)
- [x] Projects: Projects & Teams (`/projects`) ✅ **(2026-09-10)**
- [x] Projects: Tasks & Subtasks (`/projects`) ✅ **(2026-09-10)**
- [x] Projects: Time Tracking (`/projects`) ✅ **(2026-09-10)**

### Rentals
- [x] Rentals: Asset Management (`/sales/rental`) ✅ **(2026-09-12)**
- [x] Rentals: Agreements, Returns & Invoicing (`/sales/rental`) ✅ **(2026-09-12)**

### Admin / SaaS (ALL P2 MODULES COMPLETE ✅)
- [x] Admin: Audit Logs (expand `AdminAuditLog` with `EMAIL_TEMPLATE_UPDATE`, `EMAIL_TEMPLATE_RESET`, `EMAIL_TEMPLATE_TEST_DISPATCH`) ✅ **(2026-09-12)**
- [x] Admin: Email Templates (`/admin/email-templates`) ✅ **(2026-09-12)**
- [x] SaaS: Plan Upgrade/Downgrade (`/settings` Billing Tab & Actions) ✅ **(2026-09-12)**
- [x] SaaS: Platform Subscription Invoice Generation (`/admin/tenants/[id]` & `/settings`) ✅ **(2026-09-12)**

### Integrations (ALL P2 MODULES COMPLETE ✅)
- [x] Integrations: WhatsApp Business API (`/crm/whatsapp`) ✅ **(2026-09-12)** **Switched off 2026-11-12; rebuilt and back on 2026-12-02 (Phase 6 Step 6).**
- [x] Integrations: Stripe & PayPal Multi-Currency Payment Gateway Suite (`/settings`, `/portal/[token]`, `/api/webhooks/stripe`, `/api/webhooks/paypal`, `/sales/invoices/[id]`) ✅ **(2026-09-13)**

---

## ⚠️ Known Gaps in "Complete" Modules (review 2026-10-13)
These are marked done above but are simulated or not enforced. The UI now says so where users would be misled.
- [ ] **E-Way Bills**: numbers are local draft references; integrate the NIC E-Way Bill API (or rely on the JSON bulk upload) to issue real ones.
- [x] **Workflow Automation**: rules fire on real events and a daily cron (2026-10-13). Left: "update status" actions only run in the simulator.
- [x] **CRM Email**: IMAP inbox sync works (manual + daily cron); sending without an SMTP mailbox now errors instead of logging a fake send (2026-10-13). Left: open tracking.
- [ ] **Stripe / PayPal invoice checkout**: live mode isn't wired to the gateway APIs; portal online payment is switched off.
- [x] **Stripe SaaS billing**: plan comes from the price; a failed renewal keeps the plan; prices sync from Admin → Pricing automatically (2026-10-13).
- [x] **Plan upgrades**: tenants used to upgrade for free (fake `MANUAL-` payment reference). Upgrades now pay the prorated amount through Razorpay or Stripe Checkout first (2026-10-13).
- [x] **Platform Security (`/admin/security`)**: IP blocklist, maintenance mode and the signup switch are enforced (2026-10-13); 2FA, session timeout, login lockout and rate limits are enforced (2026-11-13). Left: the rate limit counts per server instance (add a Vercel Firewall rule for a hard cap); the lockout covers the app's sign-in form, not direct calls to Supabase Auth (its own limits apply).
- [x] **Web Forms**: 5 submissions / 10 min per IP, alert emails escaped and actually sent (2026-10-13). Left: CAPTCHA (the fake settings card was removed).
- [x] **Recurring invoices**: due profiles run in the daily cron (2026-10-13).
- [x] **Tests**: unit tests (`npm test`) plus integration tests of whole flows against a throwaway PGlite database (`npm run test:integration`: sign-up, invoice → payment → ledger, Razorpay plan checkout, export/close/purge) (2026-10-14). Left: browser (UI) tests.
- [x] **Password reset**: the reset email linked to a page that didn't exist; added `/auth/confirm` + `/reset-password` and branded Supabase emails (2026-10-13).
- [x] **Lint**: 0 errors (was 1,021; fixed 2026-11-12). 0 warnings (2026-11-20: 3 stale-value bugs fixed, the rest justified inline).
- [x] **Dependencies**: production 0 known vulnerabilities; updates arrive as Dependabot pull requests (2026-11-13). See "Engineering" under Open items.

---

## 🟢 P3 — Scale (Pending)
- [x] Purchase: Request for Quotation (RFQ) (`/purchase/rfq`, `/app/actions/rfq.ts`) ✅ **(2026-09-17)**
- [x] Inventory: Warehouse Management (`/inventory?tab=warehouses`) ✅ **(2026-09-10)**
- [x] Inventory: Stock Transfers (`/inventory?tab=movements`) ✅ **(2026-09-10)**
- [x] Inventory: Batch & Serial Tracking (`/inventory?tab=batch-serial`, `/app/actions/batch-serial.ts`) ✅ **(2026-09-17)** (ALL INVENTORY & WAREHOUSE MODULES COMPLETE 🏭)
- [x] Finance: Budgeting & Variance Analysis (`/finance/budgets`, `/app/actions/finance/budgets.ts`) ✅ **(2026-09-17)** (ALL FINANCE & ACCOUNTING MODULES COMPLETE 📊)
- [x] Tax (UAE): VAT Return Data, Reverse Charge (`/finance/vat-uae`) ✅ **(2026-09-12)**
- [x] Tax (KSA): Zakat Calculation (`/finance/vat-ksa`) ✅ **(2026-09-12)**
- [x] Tax (USA): Sales Tax Setup, 1099, Multi-State (`/finance/tax-us`, `/app/actions/finance/us-tax.ts`, `/lib/us-tax-engine.ts`) — 50-state + DC sales tax rules, destination vs origin sourcing, South Dakota v. Wayfair economic nexus thresholds ($100k/$500k), Form 1099-NEC & 1099-MISC contractor reporting (>= $600 threshold, W-9 tracking, 24% backup withholding), multi-state resale/exemption certificate vault, interactive tax calculator, IRS FIRE Pub 1220 CSV, and printable Form 1099-NEC recipient slip ✅ **(2026-09-18)** (ALL USA TAX MODULES COMPLETE 🇺🇸)
- [ ] Tax (Global): Withholding Tax
- [x] Invoice Features: Delivery Challan (`/sales/delivery-challans`, `/app/actions/sales/delivery-challan.ts`) ✅ **(2026-09-14)**
- [x] Invoice Features: Multi-Template Support (`/sales/invoices/templates`, `/sales/invoices/[id]`) ✅ **(2026-09-17)** (ALL INVOICE FEATURES COMPLETE 📄)
- [x] HR: Payroll Processing (`/hr?tab=payroll`, `/hr/payroll`, `/app/actions/payroll.ts`) ✅ **(2026-09-14)**
- [x] HR: Employee Portal (`/hr/portal`, `/app/actions/hr/portal.ts`) — Personal profile hub, manager perspective switcher, live IST clock-in/out desk, leave quota trackers (Casual, Sick, Annual) with leave application modal, payslip breakdown with printable view, and deliverables task management ✅ **(2026-09-17)**
- [x] HR: Performance & Training (`/hr/performance`, `/app/actions/hr/performance.ts`) — 360 appraisal cycles, employee self-reviews, manager evaluation scorecards, competency scoring radar, OKRs/goals matrix, training course catalog, and employee certifications ✅ **(2026-09-17)** (ALL HR & PEOPLE MODULES COMPLETE 👥)
- [x] Projects: Milestones, Gantt, Billing (`/projects?tab=gantt`) ✅ **(2026-09-17)** (ALL PROJECT MANAGEMENT MODULES COMPLETE 📁)
- [x] Rentals: Scheduling, Returns & Damage (`/sales/rental`) ✅ **(2026-09-12)** (ALL RENTAL MANAGEMENT MODULES COMPLETE 🏠)
- [x] Manufacturing: BOM, Work Orders, QC, MRP (`/manufacturing`, `/app/actions/manufacturing.ts`) ✅ **(2026-09-14)**
- [x] Reports: Custom Report Builder (`/reports/builder`, `/app/actions/reports/builder.ts`) — Cross-module ad-hoc reporting studio with dynamic field selectors, filters, group-by aggregations, dynamic charts, CSV/print exports, and report template persistence ✅ **(2026-09-17)** (ALL REPORTS & ANALYTICS COMPLETE 📈)
- [x] Admin: Workflow Automation (`/settings/workflows`, `/app/actions/settings/workflows.ts`) — Trigger-condition-action workflow automation engine with 6-domain triggers, recipe gallery, execution audit log, active switch, and simulator sandbox ✅ **(2026-09-18)**
- [ ] Admin: API & Webhooks
- [ ] Admin: White Labeling
- [ ] SaaS: Usage-Based Billing
- [ ] Integrations: Twilio, Tally/QuickBooks, Google/M365, Zapier/Make, Shopify/WooCommerce

---

## 📋 Open items (review 2026-11-13)
**Fixed 2026-12-01 (from Phase 4):** an expense marked paid later now posts its journal on the expense's own date (was the day it was marked paid), so the Day book, P&L and Expenses by category agree; the Tax Summary now uses the business's calendar days and converts other currencies at each document's locked rate (expenses at today's rate; no rate = left out and counted on screen). Checked: the live database has no expenses, so no old INR-default rows to correct; the INR sample expenses exist only with `ENABLE_DEMO_SEED`.

**Also fixed 2026-12-01 (review of the above):** marking an expense paid locks its row (a double click posts one journal); the Tax Summary counts only expenses in the books (an approved one is posted when paid), and its This month / Last month / quarter / year buttons follow the business's calendar; a stored exchange rate of 0 counts as missing; expense journals are numbered by their own year.

**Phase 3 (Forms) done 2026-12-01** (`PHASE3_PLAN.md`, migrations 13–16, live): leave warning and Save and send; payment terms; salesperson; discount on each line; attachments. Open from it: invoice/quote/order emails with attachments not tried against a real mailbox; Phase 4 Reports done the same day; Phase 5 HR lifecycle done 2026-12-02; Phase 6 in progress (`PHASE6_PLAN.md`).

Done on 2026-11-13 (owner's request; local commits, see git log): **Razorpay is the only payment gateway** (Stripe and PayPal removed, with the simulated invoice pay links, portal payment and Settings → Payment Gateways); **team invites are links the admin shares** (no invite email); broadcast message fixed (Super Admin only settings, 500 characters, dismissal remembered, refreshed every 5 minutes); and the fixes from the full project review: discount before tax, server checks on invoice input, payments/credit notes can't exceed what is due (row locks), credit notes in the right currency and capped at the invoice, plan credit only from real payments, unpaid plans end after a 3-day grace, payroll status guards, goods receipt checks, email header escaping, workflow webhook secrets sealed, contact balance owned by the ledger, failures reported to System Logs, noindex on test copies and real 404s, cached public website and Mumbai functions, a dashboard built on invoices and payments, a working page finder (Ctrl K), skip link and stronger focus/field contrast, and a phone layout for the invoice list.

**Also done 2026-11-13 (second pass):** all browser `confirm()` pop-ups replaced by one in-app confirm dialog; all example placeholders replaced by instructions (lint now blocks both); app text below 12 px raised; Content-Security-Policy; GitHub Actions CI (type check, lint, tests, build); form pop-ups no longer close on a stray click and scroll when tall; keyboard access for clickable rows, filter chips and wide tables; every icon button named; chart summaries; notifications open what they're about; fixed "(INR)" removed from labels; deleting a paid invoice now restores the customer's balance (one transaction); the customer invoice PDF and the plan file with personal emails are no longer published (kept locally, ignored; still in old git history).

**Sign-in security (2026-11-13, live):** verified on genesoftdev with the Fixo test account: set up by key, a password-only sign-in goes to /two-factor, app pages redirect and /api/settings/export and /api/session/activity answer 401 until the code, a wrong code is refused, the right one opens the dashboard; turned off again afterwards. The card lives on Settings → "Account & region" (was labelled "Regional").

**Security audit 2026-11-13 (Supabase advisors + code review):** fixed in code: open redirect through a tab character in `next` (`/two-factor`, `/auth/confirm`), workspace settings saved without the row lock in 15 places (company settings, invoice template, PF ceiling, closing/reopening a workspace, SaaS invoices, TDS, e-way bills, WhatsApp), raw database errors shown to users in 31 actions (now reported to System Logs), and server-side 2FA check (`awaitingSecondFactor`) behind the proxy.
- [x] `app/drop_duplicate_indexes_migration.sql` run on the live database 2026-11-13 (3 duplicate indexes dropped; the originals kept).
- [ ] Supabase Auth settings (owner, dashboard): minimum password length 8 (the app asks for 8, but Supabase's own sign-up API accepts its default of 6), Auth CAPTCHA with the Turnstile secret once keys exist, and Leaked Password Protection (needs the Supabase Pro plan). The app's login lockout only covers the app form; Supabase's built-in auth rate limits cover direct API calls.
- [ ] Left as is: `script-src 'unsafe-inline'` in the CSP (Next.js inline scripts; nonces would make every page dynamic); the WhatsApp webhook's own settings writes (module off); server-only tables (RLS on) have an explicit restrictive "no_public_api_access" policy since migration 5_advisor_cleanup (2026-11-14), which also dropped 54 redundant indexes. Supabase advisors after it: 1 WARN (leaked-password protection, needs the Pro plan), 115 INFO unused_index (kept on purpose until there is real data).

**Country tax check 2026-11-13** (`countries-tax.int.test.ts`: IN intra/inter, AE, SA, GB, US, AU, Other): fixed — Tax Summary showed taxable sales before the discount; quotes and orders took the discount off after tax (an invoice made from them came to a different total); half-cent tax rounded down (`toFixed`), e.g. US 8.875%; a business with no country was treated as India; an invalid credit note reason gave a database error.

**Project-wide bug hunt 2026-11-13** (production-audit, click-path-audit, code-review on src/lib, browser QA of every app page, silent-failure and currency scans). Fixed: recurring invoices (always CGST+SGST, line discounts dropped, made-up HSN 998313, INR profiles); order → invoice taxed before the discount; ~25 creates fell back to IN/INR; six screens kept stale data after saving (invoice payments, projects, recurring, rentals, credit notes, accounts/products); thrown messages hidden in production (plan checkout, rental/PO conversions, QC); ledger side failures only in the console; workflow simulator claimed to send; dates a day early in US time; large-amount rounding. Browser QA: 62 pages, no server errors, no client crashes.
- [x] Quotes/orders now round Indian tax per CGST/SGST half like invoices (supply type from the customer's state).

**Still open from the review:**
- [x] `app/review_indexes_migration.sql` run on the live database 2026-11-13 (17 indexes, all valid).
- [x] Creating, editing, converting (proforma) and deleting an invoice is one transaction (2026-11-13): document, customer statement, journal (`syncLedgerIn`) and stock (`syncInvoiceStock(…, tx)`) are saved together or not at all (`invoice-atomic.int.test.ts`). Other documents (payments, bills, credit notes…) still post their journal after saving via `postToLedger`.
- [x] Large create/edit forms are full pages (2026-11-13): /hr/employees/new and /[id]/edit, /purchase/orders/new, /purchase/vendors/new, /purchase/rfq/new, /projects/new, /inventory/warehouses/new and /[id]/edit, /sales/invoices/recurring/new and /[id]/edit. Quick actions (attendance, leave, receive goods, bids, tasks, time, stock moves…) stay as pop-ups.
- [x] Number series use a counter table (`document_counters`, `app/document_counters_migration.sql`, 2026-11-13): `nextSequence` locks and moves a per-business counter (never below the highest existing number); form previews use `peekSequence`. Invoices keep max+1 with a retry on a clash, since the number can be edited.
- [x] Exchange rate is stored on invoices, credit notes, payments and bills (`exchange_rate`, `app/document_exchange_rates_migration.sql`, 2026-11-13): fixed when the document is first posted (`lockedRate` in ledger.ts); ledger rebuilds and the P&L reuse it. Rate lookups take the caller's transaction.
- [x] /join and the customer portal reviewed (2026-11-13): portal links are 256-bit random tokens and invite links are signed with an expiry, so guessing isn't feasible; signed-out posts already have the per-address limit. Portal links now expire after 30 days (2026-11-14).
- [ ] A separate production database with backups (needs the owner's Supabase account). Migration history: done (`prisma/migrations`).
- [x] Thin modules switched off for launch (owner's decision 2026-11-14): Manufacturing, Inventory → Batch & serial, HR → Performance & training and Recruitment, Purchase → RFQ, Finance → Budgets and the Report builder. Out of the menu and the links to them, pages redirect to the nearest page that's on, Manufacturing and Report builder are closed to everyone (access NONE) and hidden in Team & Access and Admin → Pricing, the Enterprise plan no longer lists manufacturing and /erp no longer mentions batches/serials or appraisals. Code and data kept (`NEXT_PUBLIC_ENABLE_PARKED_MODULES=true` brings them back with the other switched-off modules). Known limits to fix before turning them back on: Batch & serial isn't linked to sales or goods receiving; Budget actuals count expenses only (not bills or payroll).
- [x] Customer portal links expire after 30 days (owner's decision 2026-11-14; `src/lib/portal-link.ts`, column `contacts.portal_token_issued_at`, migration `3_portal_link_expiry`). There was no screen to turn the portal on or share its link; the contact page now has a "Customer portal" card (turn on/off, copy link, issue a new link, expiry date; Full CRM access needed to change it). An expired link shows "This link has expired, ask <business> for a new one". Existing links get 30 days from when the migration runs.
- [x] Legal pages (Terms, Privacy, DPA) no longer mention WhatsApp or connecting your own email server (2026-11-14; switched off). Restore those lines if the modules come back. A lawyer's review is still needed.
- [x] Finance → Reports tidied (2026-11-14): one summary strip, tax summary as a link, brackets for amounts taken away, working dark mode; top customers follow the selected period (were all time).
- [x] Phone codes (2026-11-14): 4 wrong calling codes fixed, picker keyed by country, phone/postcode checks in the contact form and server.
- [x] Address data (2026-11-14): migration `4_geo_reference_data` applied; 5,268 states and 160,144 cities imported (`scripts/import-geo.mts`). State/City fields in 8 forms search them.
- [x] Indian PIN codes (2026-11-14): data.gov.in wouldn't open, so they came from GeoNames (`IN.zip`, CC BY 4.0; same India Post codes): 19,238 PIN codes, 155,541 post offices; PIN auto-fill works. The old built-in location list (`geo-locations.ts`, 10k lines) was removed.
- [x] Open-data credit (dr5hn ODbL, GeoNames CC BY 4.0) added to the Privacy page, section "Open data we use" (2026-11-14).
- [x] Sign-up page (2026-11-14): no preselected country, full list for "Other country", workspace ID from the company name, no confirm-password field, real facts in the side panel. Left: Turnstile shows a blank gap until the hostnames are added in Cloudflare.
- [ ] Require two-factor for admins: turn on at go-live (owner's decision 2026-11-14; `GO_LIVE_CHECKLIST.md`).

**Modules taken out on 2026-11-12 (owner's decision, pushed and live):**
- CRM Emails, WhatsApp and Web Forms are switched off (Bank Reconciliation was too until its Phase 6 rebuild, 2026-12-02) for every business: out of the menu, their pages redirect, public form links (`/forms/…`, `/api/forms/*/submit`) answer "not found", the invoice WhatsApp button is hidden and the daily inbox sync is skipped. Code and saved data are kept; `NEXT_PUBLIC_ENABLE_PARKED_MODULES=true` brings them back (`src/lib/features.ts`). Sending an invoice by email still works.
- The POS Terminal (`/sales/pos`) is removed completely: pages, server actions, the POS session model and the "Point of Sale" plan switch. Past POS sales remain as ordinary invoices.
- Plan features and the ERP page no longer mention any of these.
- [ ] Left over (the unused `pos_sessions` table was dropped by migration `2_drop_legacy_tables` on 2026-11-13; the legal pages no longer mention WhatsApp or own email servers since 2026-11-14): the WhatsApp webhook address still answers; web form CAPTCHA and CRM email open tracking (under "Product gaps") only matter if the modules come back.
- [x] Checked in a browser, signed in on genesoftdev (2026-11-12): the menu, Super Admin → Pricing & Plans → Limits & modules, and the invoice page.

**Check next:** sign in on genesoftdev (Fixo test business) and look at Settings → Billing, Finance → Bills and Super Admin → Subscriptions; these were changed on 2026-11-12 and verified by tests and build only.

Done on 2026-10-14: general ledger (all documents post double-entry journals; trial balance, balance sheet, account ledger, opening balances, rebuild); P&L fixed (expenses, payroll, credit notes were missing); built-in error monitoring (System Logs + email alerts, no Sentry); marketing emails with unsubscribe links; workspace data export + close workspace + super admin permanent delete; customer ledger no longer assumes INR (UAE/UK/… balances were converted from INR by mistake); payments moved to Prisma with tenant checks; integration test suite.

**Deferred until go-live (decided by the owner):**
- [ ] Rotate the credentials in old git history (repo is public): Supabase DB password, Resend key, Razorpay secrets, super admin password. See `GO_LIVE_CHECKLIST.md`.
- [ ] Database backups: Supabase free plan has none and pauses idle projects (upgrade to Pro, or a nightly dump).
- [x] Renew genesoftinfotech.com: renewed 2026-11-16, expires 2027-12-05 (checked in the registry).

**Needs a key or account from the owner:**
- [ ] Live payments (deferred until go-live by the owner): Razorpay live keys, with international cards switched on in the Razorpay account (every region now pays through Razorpay).
- [x] `SUPABASE_SERVICE_ROLE_KEY` is set on Vercel (Production + Preview, since 2026-10-15): uploads, super admin "create tenant" login and 2FA reset.
- [ ] `PLATFORM_GSTIN` for Genesoft's own subscription receipts.
- [ ] Legal review of Privacy, Terms and Refund pages.

**Product gaps:**
- [x] Enforce platform 2FA, session timeout, login lockout and rate limits (done 2026-11-13, pushed and live; CI passed). Default policy: 30-minute idle timeout for everyone, 2FA not required. Decide before go-live whether to turn on "require 2FA for admins".
- [ ] Customer portal online payment of invoices (would be through Razorpay).
- [ ] Workflow "update status" actions; CRM email open tracking; web form CAPTCHA.
- [ ] REST API (`/api/v1`) for the planned mobile app; then integrations (Tally/QuickBooks, Shopify/WooCommerce, Zapier, Google Workspace, Microsoft 365, Twilio SMS), white-labelling, withholding tax.
- [ ] Government filing APIs (GSP/NIC/FTA/ZATCA/HMRC/ATO) before turning the filing modules on.

**Accounting (left):**
- [ ] Existing businesses: run Finance → General Ledger → "Rebuild ledger" once to post documents created before 2026-10-14.
- [ ] Period lock / year-end close; fixed assets & depreciation; accruals; stock as an inventory asset (purchases of stock go straight to COGS today); customer/supplier opening balances per contact; TDS on bills in the ledger; employer PF/ESI cost in payroll; bank feeds; Tally/QuickBooks/Xero export.

**Engineering:**
- [ ] Prisma 8: still a release candidate on 2026-11-20 (npm `latest` = 8.0.0-rc.34), so not upgraded; Dependabot will offer it when final. 2026-11-20: the 3 high audit warnings (`effect` ≤3.22.0 ReDoS, GHSA-7589-6fvf-x4pw, via `@prisma/config`) fixed with an override to effect ^3.22.5; `npm audit` (dev included) = 0. Drop the override when Prisma ships a fixed `@prisma/config`.
- [x] Migrations (2026-11-13): `schema.prisma` reconciled with the live database (indexes, enum names, foreign-key rules, column types/defaults copied from it); `prisma/migrations` = `0_baseline` (live as it was) + `1_document_counters_exchange_rates` + `2_drop_legacy_tables` (pos_sessions, processed_stripe_events). `migrations.int.test.ts` keeps them in step. The old hand-written `app/*.sql` files stay as history.
- [x] Lint errors: 0 (was ~1,000; done 2026-11-12). 0 warnings since 2026-11-20.
- [x] Browser tests (Playwright, 2026-11-13): `e2e/public.spec.ts` (19 public pages on desktop + phone: status, error screens, console errors, sideways scroll; redirects, 404, sign-in gate) runs in CI against the build with a throwaway database (`e2e/ci-db.mjs`). `e2e/app.spec.ts` opens every app page signed in, with `E2E_EMAIL`/`E2E_PASSWORD` (and `E2E_BASE_URL`) set; run by hand. First signed-in run found the rate limit tripping on quick navigation (fixed: 5× for signed-in users).
- [x] `npm run lint` passes (old scripts are excluded; 0 errors).
- [x] Assumed India defaults removed (2026-11-12): new contacts, bank accounts and imported contacts/products take the business's own country and currency (`src/lib/tenant-defaults.ts`; forms prefill from `useTaxRegime`); a product row without a name is rejected; the fixed "+12%" on the Super Admin dashboard is gone.
- [ ] Still assumed: demo bank seeds use INR (only with `ENABLE_DEMO_SEED`). (Done 2026-11-12: a contact import row with no name and no email is refused instead of being saved as "Imported Contact".)
- [ ] Fixo test business (hydration error #418 on `/settings` no longer appears on genesoftdev, checked 2026-11-12): billing shows a renewal date in the past (old free-upgrade data) and it has no bills, so the bills list fix is verified by tests only.
- [x] `npm audit` from `app/` is correct again: the root workspace and its stale lockfile were removed (2026-11-13).
- [x] Root `package-lock.json` removed; the root `package.json` only forwards `build`/`start` to `app/` (2026-11-13).
- [x] Dependabot updates merged 2026-11-14 (#1 #2 #4 #5 #6 #7 #9: GitHub Actions 7, 20 production packages incl. @supabase/ssr 0.12 and React 19.3, dev tools, ESLint 10, vitest 5, lucide-react 1.71). CI green, production deploy Ready, all 43 browser tests pass on genesoftdev.
- [ ] TypeScript 7 (Dependabot #8, kept open on purpose): type check, build and tests pass; only lint fails because typescript-eslint doesn't support TypeScript 7 yet (typescript-eslint#10940). Merge once a typescript-eslint release with support is on main and #8's CI is green.
- [ ] Error alerts go to and come from errorserp@genesoftinfotech.com (2026-11-13): the owner creates that mailbox.
- [x] Dependabot #10 (lucide-react 1.72, papaparse), #11 (@types/node 26) and #12 (shadcn 4.23) merged 2026-11-16. The login-lockout integration test that failed now and then (a failure in the same millisecond as the reset) is fixed.
- [x] Modals on the native `<dialog>` element (2026-11-16): Dialog, AlertDialog and Sheet use `showModal()` with CSS open/close animations; the 10 hand-made overlays and the website's phone menu use them; dropdowns portal into the open dialog and toasts sit in the top layer.
- [x] Tab bars (2026-11-16): one row that scrolls sideways when the tabs don't fit (Inventory's tabs spilled over the page on phones); 18 grid/wrap overrides removed. Header rows, a table and card grids on 13 pages no longer run off phone/tablet screens. All 56 pages checked at 390, 768, 1024 and 1366 px.
- [x] Light/dark follows the user's device in the app and on the website (owner's decision 2026-11-16): theme toggles removed, old saved choices cleared, Privacy and Cookie Policy updated. The website theme script no longer triggers React's "script tag" warning, and the website keeps the right theme after in-app navigation.
- [x] Super Admin pages checked 2026-11-16 at 390, 768, 1024 and 1366 px (all 22 pages + a business's page): System Logs, Email Templates, Users, the business page (header, tab buttons) and the dashboard's incident feed no longer run off the screen.
- [x] Penetration test 2026-11-16 (local copy, Fixo and Genesoft accounts, nothing destructive): SQL injection, reflected and stored XSS, cross-business access by id, role/plan escalation, forged Razorpay webhook, cron and export without credentials, open redirect, password guessing and a 400-request burst were all stopped. One hole found and closed: any signed-in member could insert/update/delete their own business's rows directly through Supabase's REST API (skipping roles, ledger, limits and audit). Migration `6_no_direct_table_access` removed those rights; re-test: all direct writes refused, app pages, 156 integration and 159 unit tests pass.
- [ ] From the pentest: "page not found" answers with HTTP 200 instead of 404 (harmless); the app's rate limit is per server instance, so add a Vercel Firewall rate-limit rule and turn on Bot Protection (Vercel dashboard: Firewall shows "Not configured", Bot Protection off); set `TURNSTILE_SECRET_KEY`; drop `'unsafe-inline'` from the script CSP (needs nonces).
- [x] Email Templates preview renders in an empty-sandbox iframe (no scripts, forms or cookies) (2026-11-17).
- [x] Found by a tester in Saudi Arabia (2026-11-17): editing a company crashed (the edit pages took form defaults from a `"use client"` file, which are empty on the server; contact, deal and lead edit had the same flaw), the company form preset India and saved a typed country with India's code, and the sidebar showed the Genesoft mark instead of the business's uploaded logo. All fixed and live (4ec135f); the tester's two companies corrected to Saudi Arabia.
- [x] Country tax names everywhere (2026-11-18, live at 1986f94): outside India the invoice form, expenses, bills, delivery challans, credit notes, products, contacts list, the screen invoice templates and Settings → tax groups show the business's own tax (e.g. VAT 15% for Saudi), not GST/HSN/PAN/GSTIN or India/18%. Expenses offer the country's own rates; delivery challans no longer save "27-Maharashtra" as the place of supply (the customer's state is used); the error page's "Go to dashboard" opens the dashboard; `client-boundary.test.ts` fails if a server file imports a plain value from a `"use client"` file. Tax groups a business saved earlier as IN/GST 18% are not changed.
- [x] Dependabot alerts cleared 2026-11-16: the shadcn CLI was removed (its deepmerge had no fix; the one stylesheet it provided is kept in `src/app/shadcn-tailwind.css`, add components with `npx shadcn@latest add`), and minimatch is overridden to 11.0.8 for typescript-eslint. `npm audit`: 0 vulnerabilities.
- [ ] **Zoho comparison (2026-11-29):** `ZOHO_COMPARISON.md` compares Genesoft with Zoho Books and Zoho People (modules, screens, measured design) and proposes six phases (Books list/detail screens, HR leave/attendance/shifts, forms, reports, HR lifecycle, later items). Owner to pick a phase and answer its open questions; plan before building.
- [x] **Font bug (found 2026-11-29, fixed in Phase 1 Step 0):** Inter is loaded in `src/app/layout.tsx` (`--font-inter`), but `globals.css` sets `--font-sans: var(--font-geist-sans)`, which is never defined, so the app shows the system font. One-line fix; part of the design decisions in `ZOHO_COMPARISON.md` Part 2b.
- [x] Sidebar footer "overlap" (2026-11-29): it was the Next.js dev-tools button, shown only on a local dev server; the avatar now uses the brand colour.
- [ ] Zoho People Enterprise 30-day trial started 2026-11-29 on the owner's Zoho account for the comparison; it ends about 2026-12-29 and returns to Free (nothing to do unless the owner wants to keep it).
- [x] **Standard invoice layout (2026-11-29):** the Classic layout became "Standard Tax Invoice", the default for every business, following the owner's India sample (all countries) and the bilingual Saudi sample (businesses in Saudi Arabia), on screen and in the PDF (Arabic font included). New fields: Udyam no. (India), Arabic name, CR no. and national address (Saudi) in Company profile; customer VAT/CR no. and national address for Saudi customers; quotation number on invoices. Fixed on the way: editing an invoice dropped its "This invoice only" template and its sales-order link (which stops an order being invoiced twice).
- [ ] Standard invoice, owner to check: Saudi "amount invoiced" words read "One Thousand Five Hundred Eighty Seven Riyals Only" (the sample wrote "One Thousand, Five Hundred And Eighty-Seven Riyal"); the sample's "Inspector Name" row is left out (specific to that business). (Arabic address and Fixo's test profile and logo were added 2026-12-01.)
- [x] **Invoice footer and border (2026-11-29):** every invoice (all five layouts, every country, screen and PDF) ends with "Powered by [Genesoft mark] Genesoft Infotech"; PDFs show the page number on every page (it never printed before: a react-pdf line-height quirk). The Standard India layout sits on a white page with margins so its border shows like the sample. Fixed on the way in the other layouts' PDF: the title overlapped the invoice number and the Grand Total amount was blue on blue.
- [x] **Phase 1 Step 1 (2026-11-29):** shared list-and-detail screen (`DocumentWorkspace`, `DocumentListPane`) with saved views, coloured status text, "Overdue by N days" and bulk actions (Export CSV, Mark as sent, Delete drafts), live on invoices; the other documents follow in Steps 2–6. Fixed on the way: sending a draft invoice by email made it SENT but never added it to the customer's statement (balance) and skipped the credit-limit check.
- [x] **Phase 1 Step 2 (2026-11-29):** Quotes get the list + detail screen: the quotation in the Standard layout (screen and PDF), Send by email, Convert to invoice (new; carries the quotation number) and to sales order, Mark sent / accepted / declined, saved views and bulk actions; saving a quote opens it. Fixed: list dates showed the day before for viewers east of UTC (rows without a time zone were read as local time).
- [x] Projects page (old screen, fixed 2026-12-07): the project picker and priority filter came from the server empty (Radix `SelectValue` is blank until its options mount), so they showed blank until the page loaded its script; they and the task cards' status pickers now pass the chosen label as `SelectValue` children (as Timesheets, 4441bca). The dialog pickers open after load and were already filled. Each card's status picker is now named "Status of <task>" for screen readers (it was "Backlog" on every card). The header picker overlapping "Log hours" was fixed in 53fe96e.
- [ ] **Phase 6 (started 2026-12-02, `PHASE6_PLAN.md`):** owner picked transaction locking, vendor credits, recurring bills/expenses (as drafts), approval chains (expenses, bills, POs, timesheets), timesheets, bank reconciliation (rebuild lean); help desk/surveys/LMS/OKR/benefits left for later. Step 1 transaction locking done (live b591f6d): Finance → Lock period. Step 2 vendor credits done (migration 25): Finance → Vendor Credits; also fixed: customer credit notes used on an invoice weren't given back when that payment or invoice was deleted, and cash flow counted credit uses as cash. Step 3 recurring bills and expenses done (migration 26): Finance → Recurring Bills & Expenses. Step 4 approval chains done (migration 27): Approvals inbox, Finance → Approval Rules. Step 5 timesheets done and live (migration 28 applied, ad87af3, CI green): Projects → Timesheets, submit a week for approval; with a timesheet rule only approved weeks are invoiced. Browser-checked end to end on Fixo 2026-12-02 (rule → log 6 h → submit → approve → delete refused → draft invoice INV-2026-27-0002 ₹7,080 → hours "Invoiced"); Fixo keeps the timesheet rule and that draft. Step 6 bank reconciliation rebuilt (migration 29 applied): Finance → Bank Reconciliation back on; browser-checked on Fixo 2026-12-02 (statement STMT 1–2 Dec 2026 finished there, with expense EXP-2026-0001 and transfer JE-2026-0003 to Cash; the old March demo statement is left open). Next: Step 7 check everything.
- [x] **Phase 5 HR lifecycle (2026-12-02):** Steps 0–7 done (`PHASE5_PLAN.md`): employee files, letter templates and issued letters (also to candidates), salary revisions with payroll paying the salary in force, onboarding/offboarding checklists, exits with exit interview, letter requests; migrations 19–24 applied; axe sweep 128 checks clean. Also fixed: payroll now pays leavers up to their last working day (they were left off their last month's run). Owner decision 2026-12-02: payroll now includes employees on Probation and On leave (they were skipped); their pay follows leave and attendance. Still open: a pass as a plain employee login.
- [x] **Phase 4 Reports (2026-12-01):** Steps 0–6 done (catalog, receivables/payables ageing and balances, sales by customer/item/salesperson, day book, expenses by category, HR reports); migrations 17–18 applied; axe sweep 144 checks clean. Still open: scheduled report emails (owner: later), Tax Summary currency conversion, the expense issues above.
- [x] **Phase 2 Step 10 (2026-12-01):** checks: tsc, lint, 414 tests; axe sweep of all 23 Phase 2 pages light/dark at four widths clean; Chrome as Fixo. Phase 2 (HR foundation) complete. Still open: a hands-on pass as a plain employee login (none exists for testing); next phase per `ZOHO_COMPARISON.md` (Phase 3 Forms, Phase 4 Reports, Phase 5 HR lifecycle) to be chosen by the owner.
- [x] **Phase 2 Step 9 (2026-11-30):** Recruitment rebuilt and switched back on: job openings, candidates by stage, private CV uploads, interviews in the business's time, Make employee from an offer, deleting a candidate's data. Fixed on the way: candidates/interviewers from other businesses were accepted; stages could jump to Hired without an employee; CVs were typed links; CV uploads over 1 MB failed (website careers form too). Next: Step 10 checks.
- [x] **Phase 2 Step 8 (2026-11-30):** Performance & training rebuilt and switched back on: review cycles, reviews (self-review by the employee in the portal, reviewer's evaluation), weighted goals, training programmes with seats and scores. Fixed on the way: reviews accepted employees from other businesses, anyone with HR edit could write someone's self-review, ratings weren't checked, reviews were pre-filled with made-up scores. Next: Recruitment rebuilt (Step 9).
- [x] **Phase 2 Step 7 (2026-11-30):** My Space (portal: upcoming holidays, managers' waiting list) and Organization for every member (directory, departments, birthdays, new joiners, holidays). Next: Performance & training rebuilt (Step 8).
- [x] **Phase 2 Step 6 (2026-11-30):** payroll loss of pay follows each leave's own type (paid/unpaid), marked absences and the joining date; the pay run shows paid leave and the LOP amount per person. Fixed on the way: payroll's month bounds and joining proration used the server's local time; the pay run showed every business's amounts in rupees; absences before joining or on weekends were docked; loss of pay had no cap; the run's employee count included people not on it; green buttons on the payroll page failed text contrast. Next: My Space and Organization (Step 7).
- [x] **Phase 2 Step 5 (2026-11-30):** shifts: working hours, grace, breaks, half-day mark, default shift, assignments from a date; late/early/half-day marks on attendance (migrations 11–12 applied). Fixed on the way: the made-up 5-hour half-day rule; payroll didn't count LATE days as present. Next: loss of pay from leave types and payable days in payroll (Step 6).
- [x] **Phase 2 Step 4 (2026-11-30):** attendance: week views with payable days, breaks, correction requests, today's team board (migration 10 applied). Fixed on the way: clocking out without clocking in invented an 8-hour day; manual 'Present' invented 8/4 hours; attendance days followed the server's time zone (UTC), so early-morning clock-ins in India landed on the previous day. Fixo's demo employee 'Aarav Sharma' (@genesoft.internal) was deleted at the owner's request (nothing was linked to it). Still open: shifts and late marks (Step 5).
- [x] **Phase 2 Step 3 (2026-11-30):** work week (weekend days, none assumed), holidays per year with CSV import, comp-off requests and approvals (migration 9 applied); leave days skip weekends and holidays; payroll splits leave by working days. Fixed on the way: payroll month bounds used the server's local time zone for the leave split. Still open: attendance week view and corrections (Step 4), shifts (Step 5).
- [x] **Phase 2 Step 2 (2026-11-30):** leave balances: leave year (calendar or financial), joining-month proration, monthly build-up, carry forward, adjustments by hand with reasons (migration 8 applied); HR → Leave balances for everyone and per employee. Still open: work week and holidays (Step 3), LOP from leave types in payroll (Step 6).
- [x] **Phase 2 Step 1 (2026-11-30):** each business defines its own leave types (HR Settings → Leave types; migration 7 applied). Fixed on the way: the employee portal showed made-up allowances (12 casual / 12 sick / 18 earned) for every business; the portal skipped the overlapping-leave check; HR screen and portal counted days differently. Still open (later steps): leave year, carry forward, adjustments (Step 2), work week and holidays (Step 3), LOP from leave types in payroll (Step 6).
- [x] **Phase 1 Step 8 (2026-11-30):** checks. tsc, lint and all tests pass (new: invoice list loader, Payment due totals, statement date range). Axe sweep of every Phase 1 page and its first record, light and dark, at 1366/1024/768/390, plus key Super Admin pages: clean after two fixes (detail pages had no h1 on phones and tablets; the invoice/quote/order preview scrolled sideways without keyboard access). Found in Fixo's data, not fixed: invoice INV-2026-0001 (Metro, ₹59,000, SENT, September) has no due date and no customer statement entry, so it isn't in Overdue or the Payment due strip; the owner decides whether to give it a due date.
- [x] **Phase 1 Step 7 (2026-11-30):** invoices list polish: Payment due strip (overdue / due today / due within 30 days, after payments, business currency), balance due on overdue and part-paid rows and in the CSV, "What's next?" on drafts (Send invoice / Mark as sent). Drafts no longer read "(overdue)".
- [x] **Phase 1 Step 6 (2026-11-29):** items get the list + detail screen (goods/services/low stock/inactive views, search, import/export; item page with selling and last purchase price, stock on hand and by warehouse, units sold, where it was sold and bought). The old list showed only the first 10 items. Still open: a stored purchase price and income/expense account per item (needs a migration).
- [x] **Phase 1 Step 5 (2026-11-29):** bills and credit notes get the list + detail screen (overdue bills with what's still due, bulk delete of draft bills; credit notes show what's left, where they were used and refunds, with Use on an invoice / Refund / Void) and a full-page New credit note form that uses the business's own tax rates (the old pop-up assumed 18% and an HSN code). Still open: credit note PDF and email, "Create credit note" from an invoice.
- [x] **Phase 1 Step 4 (2026-11-29):** customers get the list + detail screen with an amount strip, New transaction (invoice / quote / order for that customer), and Overview / Transactions / Statement / Activity tabs. Fixed on the way: the customer's Overdue amount was always 0; the statement showed database ids instead of document numbers; same-day entries could show the wrong balance. Still open: statement PDF and share link.
- [x] **Phase 1 Step 3 (2026-11-29):** sales orders get the list + detail screen: the order in the Standard layout (screen, PDF, emailed confirmation), Convert to invoice (shows the invoice once billed), status steps with forward-only rules, saved views and bulk actions. Code reviews of Steps 1–3 (the `code-review` skill) found and we fixed: Send by email could email a draft that never reached the books; a quote could be billed twice (directly and through its order, or from two tabs); invoiced orders could be deleted or cancelled; statuses could move backwards; cancelled orders could be emailed; cancel/delete weren't in the activity log; CSV export didn't escape spreadsheet formulas.
- [ ] Small follow-ups from the reviews (not bugs today): the quote/order PDF routes answer 500 instead of 403 for members without Sales access; the bulk Delete button shows for every role (the server refuses non-managers).
- [x] **Unslop pass (2026-12-06 – 2026-12-07):** every visible screen restyled in five reviewed batches: website (44e2986), app shell, dashboard, sign-in and a mechanical pass (67d6d0c), stock and sales extras (5e4b1a9), HR and Projects (11fe958 + 2893c75), CRM, finance screens, Settings and Super Admin (09ae2f2). Sentence case everywhere (table headers too), weights 400–600, orange only for the main action and the key number, grey stat icons without tiles, status colours kept, no gradients, glows, blur, pulse, hover zoom, emoji or "!". India-only wording now follows the business's country on those screens. Website: a sample invoice replaces the hero icon tiles and calm call-to-action cards replace the orange bands. Hidden modules (filing screens, budgets, web forms, emails, WhatsApp, RFQ, report builder, manufacturing, batch & serial) were left as they were. Rules: `CLAUDE.md` → App look.
- [x] Unslop follow-ups (2026-12-07): the Gantt "Today" label had no width of its own (now centred on the line), and week/month headers started before the timeline, so the today line sat a week early (first and last columns are now cut to the timeline); the project picker no longer overlaps "Log hours" (fills its box, long names end in "…"); the Super Admin "Global presence" donut is a ranked list of countries by name; plan and billing cycle read "Enterprise", "Monthly" across Super Admin (no invented "MONTHLY" default); workflow rule cards and category badges are neutral. Not bugs: the missing currency symbols on Projects budget and Expenses appear about a second after load (the business currency loads after the page); the "empty" Super Admin charts were screenshots taken mid-animation.
