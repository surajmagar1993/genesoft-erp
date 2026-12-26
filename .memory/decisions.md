# Architectural Decisions Log

## [2026-03-20] Supabase Integration
- **Context**: Transitioning from static/mock data to real Supabase auth and storage.
- **Decision**: Use `@supabase/ssr` for Next.js App Router integration.
- **Rationale**: Preferred way to handle cookies and server-side sessions in Next.js 15.
- **Status**: ✅ Complete — client/server utilities live at `src/lib/supabase/`.

---

## [2026-03-21] Server Actions for CRM CRUD
- **Context**: Needed CRUD operations for Contacts, Leads, Deals, Companies.
- **Decision**: Use Next.js Server Actions (`src/app/actions/crm/*.ts`) instead of API routes.
- **Rationale**: Reduces boilerplate, colocates data logic, works natively with App Router.
- **Status**: ✅ Complete — all 4 modules have full create/read/update/delete actions.

---

## [2026-03-23] Git Branching Strategy
- **Context**: First major feature push after CRM CRUD completion.
- **Decision**: Push directly to `main` branch on GitHub (`surajmagar1993/genesoft-erp`).
- **Rationale**: Single-developer project at MVP stage; branching strategy to be added pre-team.
- **Status**: ✅ Pushed — commit `bc3ce3c` (36 files, 1902 insertions).

---

## [2026-03-23] Environment Variable Management
- **Context**: Preparing for Vercel deployment.
- **Decision**: Keep secrets in `.env.local` (gitignored). Export to `env_vercel.txt` on Desktop only.
- **Rationale**: `.env` files are in `.gitignore`. No secrets committed to GitHub.
- **Variables**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `DATABASE_URL`.
- **Status**: ✅ Done — `env_vercel.txt` saved on Desktop for manual Vercel import.

---

## [2026-04-01] Import / Export Data (Bulk Data Management)
- **Context**: Users need to migrate existing data in/out of the ERP without manual entry.
- **Decision**: Use `papaparse` for client-side CSV processing and Supabase `insert()` batching.
- **Rationale**: Keeps CSV logic in the browser to avoid server timeouts/huge payloads; handles large inserts in one DB trip.
- **Status**: ✅ Complete — integrated into Contacts and Products clients.

---

## [2026-04-07] Multi-Currency Support (Cross-Currency Ledger)
- **Context**: Businesses need to invoice in USD/AED/SAR while maintaining a primary INR balance for contacts.
- **Decision**: Implement a central `formatCurrency` utility and an exchange-rate-aware `recordTransaction` ledger logic.
- **Rationale**: Decouples presentation from data. Ledger conversion ensures that mixed-currency transactions result in accurate base-currency balances without manual math.
- **Status**: ✅ Complete — implemented in `ledger.ts`, `exchange-rates.ts`, and all sales/finance modules.

---

## [2026-04-08] Force-Dynamic for DB-Dependent API Routes
- **Context**: `npm run build` was failing with `DATABASE_URL is missing` during static analysis of `/api/invoices/[id]/pdf`.
- **Decision**: Add `export const dynamic = "force-dynamic"` to any API route that initializes Prisma or reads the DB.
- **Rationale**: Next.js's build phase runs static analysis which triggers Prisma's singleton init. `force-dynamic` opts the route out of static generation entirely.
- **Impact**: All future DB-touching API routes must include this export. This is now a documented rule in `AI_CONTRIBUTOR_CONTEXT.md`.
- **Status**: ✅ Applied to `/api/invoices/[id]/pdf/route.ts`. Build passes with exit code 0.

---

## [2026-04-08] Recharts for SaaS Admin Dashboard
- **Context**: Super Admin dashboard needed interactive data visualizations for tenant growth and platform health.
- **Decision**: Install `recharts` instead of alternatives (Chart.js, Victory, D3).
- **Rationale**: `recharts` is React-native (composable JSX), TypeScript-friendly, lightweight, and widely adopted. No canvas vs SVG tradeoffs needed at this scale.
- **Components built**: `LineChart` (Tenant Growth), `PieChart` (Global Presence) — both inside a `"use client"` component (`DashboardCharts.tsx`).
- **Status**: ✅ Complete — `recharts` v2 installed and operational.

---

## [2026-04-08] ERP-Wide Placeholder Standardization
- **Context**: Form fields across the app contained hardcoded example values (e.g., `"QT-2024-001"`, `"John Doe"`, `"ACME Corp"`) that made the product feel unpolished for new tenants.
- **Decision**: Replace all hardcoded example placeholder values with instructional, generic text.
- **Rationale**: Hardcoded examples confuse users, make the UI look unprofessional to enterprise buyers, and can cause confusion if a user submits a form without clearing the placeholder value (in some older browsers/implementations).
- **Scope**: CRM, Sales, Finance, Auth, and Settings modules.
- **Status**: ✅ Complete across all P1 modules.

---

## [2026-09-10] Super Admin Tenant Management CRUD & Auto-Seeding
- **Context**: Super Admins needed full lifecycle controls to provision, inspect, modify, and govern business tenants directly from the Command Center (`/admin/tenants`).
- **Decision**: Build `/admin/tenants/new` (manual provisioning), `/admin/tenants/[id]` (360° profile with user roster, usage metrics, and audit history), and update actions directly in `app/actions/saas/admin.ts`. Auto-seed 39 standard Chart of Accounts (Assets, Liabilities, Equity, Revenue, Expenses) atomically upon tenant creation.
- **Rationale**: Keeps platform tenant administration self-contained without requiring direct database access or manual SQL scripts; ensures any new tenant starts with a fully functional accounting foundation immediately.
- **Status**: ✅ Complete — routes live, dynamic server-rendered, and build verified.

---

## [2026-09-10] Codebase Hygiene: Orphaned Root Elimination & Prisma 7 Driver Adapter Standardization
- **Context**: A legacy empty directory `src/` existed at the project root while active code lived in `app/src/`, and `schema.prisma` contained a deprecated `previewFeatures = ["driverAdapters"]` flag for Prisma 7.4+.
- **Decision**: Safely remove root `src/` and strip the deprecated preview flag from `schema.prisma`.
- **Rationale**: Eliminates developer and tool confusion between root and app codebases, and eliminates compiler deprecation warnings.
- **Status**: ✅ Complete — `npx prisma validate` passes with zero warnings.

---

## [2026-09-10] Multi-Warehouse Inventory Architecture & Default Provisioning
- **Context**: Physical businesses and enterprises manage stock across multiple storage depots, branches, or retail counters.
- **Decision**: Implement a 3-tier inventory model: `warehouses` (facility metadata), `warehouse_stocks` (per-facility SKU quantities and reorder thresholds), and `stock_movements` (immutable transaction log). Auto-provision a default "Central Logistics Hub" (`WH-MAIN`) when a tenant first visits `/inventory` to avoid empty-state friction.
- **Rationale**: Ensures enterprise-grade multi-location traceability without breaking existing single-depot simplicity or requiring manual data migrations.
- **Status**: ✅ Complete — PostgreSQL migration applied with RLS, server actions live, and UI operational.

---

## [2026-09-10] Monorepo Workspace Delegation & Deployment Safety
- **Context**: Standard cloud platforms (Vercel, Docker, Railway) require root-level repository orchestration when the Next.js app is hosted in a subdirectory (`app/`).
- **Decision**: Add root `package.json` utilizing npm workspaces (`"workspaces": ["app"]`) with delegation scripts for `build` and `start`, update root `.gitignore`, and generate `DEPLOYMENT_AUDIT.md`.
- **Rationale**: Guarantees zero build-time friction regardless of whether the hosting platform detects the root directory or the `app` subdirectory.
- **Status**: ✅ Complete — verified with passing root `npm run build` and `PORT=3001 npm start`.


---

## [2026-10-13] Security Hardening & Honest Feature Labels
- **Context**: A full code review found cross-tenant writes (Prisma bypasses RLS), unsigned/forgeable webhooks, plaintext stored credentials, and modules that looked finished but were simulated.
- **Decision**: Scope every by-id query to `tenantId` and verify referenced ids; admin-only settings via `getTenantAdminId()`; verify Razorpay/PayPal/WhatsApp webhook signatures and fail closed (PayPal and Stripe later removed, 2026-11-13); encrypt tenant credentials with `ENCRYPTION_KEY` (`secret-box.ts`); gate demo seeders behind `ENABLE_DEMO_SEED`; rename `middleware.ts` → `proxy.ts` for Next.js 16; label e-way bills as drafts and mark workflows, mailbox sync and live checkout as not yet available.
- **Rationale**: The application layer is the only tenant boundary, and statutory documents must not look government-issued when they are not.
- **Status**: ✅ Implemented and build-verified; `app/harden_profiles_rls.sql` applied on the live DB later (2026-10).

---

## [2026-10-14] General Ledger as the Source of Truth for Accounts
- **Context**: Reports read `accounts.balance` and documents never posted journals, so trial balance and P&L disagreed.
- **Decision**: `postToLedger(tenantId, { kind, id })` (`src/lib/ledger.ts`) rebuilds each document's journal from its current state (old one voided), idempotent and never throws; reports read POSTED journal lines; `accounts.balance` is only a cache; "Rebuild ledger" re-posts everything.
- **Status**: ✅ Live. Existing workspaces need one "Rebuild ledger".

---

## [2026-10-15] One Data Path (Prisma) and Per-Member Module Access
- **Context**: Mixed `supabase.from()` and Prisma queries drifted in column names and skipped tenant checks; businesses couldn't invite staff or limit what they see.
- **Decision**: All table access through Prisma (`toRow`/`fromRow` for snake_case screens; guard test). Team access per member and module (NONE/VIEW/EDIT/FULL) in `tenants.settings.team`, invites as signed links; the Super Admin sees everything but only suspends.
- **Status**: ✅ Live.

---

## [2026-10-15] Company Website and CMS in the Same App
- **Decision**: genesoftinfotech.com is the company site (`(marketing)`), the ERP product lives under `/erp`; content edited in Super Admin → Website (`site_*` tables, draft → publish); separate site theme tokens. Plan: `WEBSITE_OVERHAUL_PLAN.md`.
- **Status**: ✅ Phases 1–2 live; legal pages editable; live on genesoftinfotech.com with Turnstile on since 2026-12-27.

---

## [2026-11-12] Switch Off Unfinished Modules, Remove POS
- **Decision**: CRM Emails, WhatsApp, Web Forms and Bank Reconciliation hidden behind `NEXT_PUBLIC_ENABLE_PARKED_MODULES` (code and data kept); the POS Terminal removed completely. Not advertised while off.
- **Status**: ✅ Live. Superseded 2026-12-16: Emails, WhatsApp and Web Forms deleted (migration 37); Bank Reconciliation rebuilt and on. `pos_sessions` dropped.

---

## [2026-11-13] Razorpay Only; Plan Changes Only After Payment
- **Decision**: Stripe and PayPal removed; Razorpay for every region. Plan changes applied only by `applyPlanChange` after the gateway confirms (locked, idempotent); Super Admin plan grants are recorded as `compedByPlatform` with ₹0 receipts; unpaid plans fall to Free after a 3-day grace.
- **Status**: ✅ Live.

---

## [2026-11-13] Enforce Sign-in Security
- **Decision**: The Admin → Security policy is enforced: TOTP two-factor at `/two-factor` (required for admins only when `enforce2FA` is on), idle timeout via a signed cookie, login lockout (15 min) and per-user/per-IP rate limits in the proxy (in memory per instance).
- **Status**: ✅ Live (2767d06). Default policy: 30-minute idle timeout, 2FA not enforced.

## [2026-11-16] Light/dark follows the device; native dialogs
- **Decision**: The owner asked for the theme to be automatic: the app and the website follow the user's device light/dark setting, with no toggle and nothing stored. Modals moved to the native `<dialog>` element (top layer, inert page, Esc, focus return) with CSS animations instead of Radix overlays.
- **Status**: ✅ Pushed 2026-11-16 (see git log). Cookie Policy and Privacy updated to match.

## [2026-11-16] No direct table access for signed-in users
- **Decision**: A penetration test found that any signed-in member could insert, update and delete their own business's rows through Supabase's REST API with their login token, skipping the app's role/module checks, ledger, plan limits and audit. The app only uses Prisma, so `anon`/`authenticated` lost all table, sequence and function rights (migration `6_no_direct_table_access`), keeping `SELECT` on `profiles` (proxy role check) and `support_messages` (Realtime chat), both still under RLS.
- **Status**: ✅ Applied to the shared database 2026-11-16; attacks re-run and refused; pages and all tests pass.


## [2026-12-02] Phase 5 HR lifecycle; salary is the monthly gross; payroll covers everyone employed
- **Decision**: Owner chose: letters from each business's own templates, printed by the browser on the letterhead; a salary history that payroll follows (each month at the salary in force on its last day); each business's own onboarding/offboarding checklists; employees see and upload their own files. The employee salary figure is the **monthly gross** (payroll already split it into basic/HRA/…; the form now says so). Payroll includes Active, Probation and On leave staff, and leavers in their last month up to their last working day.
- **Status**: ✅ Live (c72d21b), migrations 19–24.

## [2026-12-02] Phase 6 scope and transaction locking
- **Decision**: Owner chose locking, vendor credits, recurring bills/expenses (as drafts), approval chains (expenses, bills, POs, timesheets), timesheets and a lean bank reconciliation rebuild; HR extras later. Locking: `settings.books.lockDate`, admins reopen with a reason; checked in every dated money action and in the ledger (locked journals are never voided or re-posted).
- **Status**: ✅ Step 1 live (b591f6d); Steps 2–7 in `PHASE6_PLAN.md`.

## [2026-12-16] Unused modules deleted instead of parked
- **Decision**: CRM Emails, WhatsApp, Web Forms, RFQ, Budgets and the Report builder removed with their tables (migration 37). Manufacturing and Batches stay switched off.
- **Status**: ✅ Live.

## [2026-12-27] Website live; what stays where
- **Decision**: genesoftinfotech.com uses Vercel's nameservers; mail stays on the GoDaddy hosting, which also serves other domains, so it is kept. Plan payments stay closed on the real site until live Razorpay keys. The repo stays public. Backups wait for Supabase Pro (nightly job built, tested, switched off). CI no longer cancels runs on `main`.
- **Status**: ✅ Live.

## [2026-12-27] Leftover files removed
- **Decision**: loose SQL scripts, one-off check scripts, 10 old `verify-*` scripts, unused components and starter files deleted; all `.md` files kept. The live access rules were saved first in `app/prisma/access-rules.sql`. The 7 `verify-*` scripts for the hidden tax engines stay until those engines have unit tests.
- **Status**: ✅ Done.
