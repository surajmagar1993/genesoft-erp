# Project Patterns & Conventions

## UI Patterns
- **Full-page Forms**: Forms are standard pages at `[base]/[module]/new/page.tsx` or `[base]/[module]/[id]/edit/page.tsx`.
- **Layout Wrapper**: `flex flex-col min-w-0 overflow-y-auto overflow-x-hidden p-6 w-full`.
- **Stats Grid**: 4-column responsive grid for module dashboards.
- **Client Components**: Data-fetching list pages use a `*Client.tsx` component (e.g., `CompaniesClient.tsx`) to keep the page server-rendered.
- **Currency Formatting**: Always use the global `formatCurrency(amount, code)` helper from `@/lib/utils` for consistent display across the app (replaces hardcoded "INR" or "₹").
- **Currency Selection**: Currency is determined by the entity (Invoice, Bill, etc.), falling back to the Contact's preferred currency, then the business's own currency. Never assume INR, `en-IN`, 18% or Maharashtra (see `CLAUDE.md` → Countries & tax).

## Form Placeholder Rules (Enforced — 2026-04-08)
- **NEVER** put hardcoded example values in form field placeholders.
- ❌ Wrong: `placeholder="QT-2024-001"` or `placeholder="John Doe"`
- ✅ Right: `placeholder="Enter quotation number"` or `placeholder="Contact full name"`
- This applies to ALL modules: CRM, Sales, Finance, Auth, Settings.

## Admin Dashboard Patterns (New — 2026-04-08)
- **Server Component**: `admin/dashboard/page.tsx` fetches all 4 data sources in parallel using `Promise.all`.
- **Client Charts**: `DashboardCharts.tsx` is a `"use client"` component using `recharts`.
- **Null Safety**: All admin health metrics MUST use null-coalescing: `health.metrics?.tenants ?? 0`.
- **KPI Trend Source**: Trend percentages are currently static; wire to `getDashboardCharts()` when historical data grows.

## SaaS Admin Tenant Management Patterns (New — 2026-09-10)
- **Server Actions Location**: Tenant administration actions reside in `app/src/app/actions/saas/admin.ts`.
- **Authorization Guard**: Every tenant management action calls `await ensureSuperAdmin()` before touching data.
- **Audit Logging**: Any tenant modification (plan update, trial extension, status toggle, profile edit, creation) MUST log to `AdminAuditLog` with `adminId`, `adminEmail`, `action`, `targetId`, `targetType: "TENANT"`, and metadata JSON.
- **Atomic CoA Provisioning**: Tenant creation atomically seeds 39 hierarchical Chart of Accounts entries using `prisma.account.createMany({ skipDuplicates: true })`.
- **Tenant Detail Architecture**: Server component `admin/tenants/[id]/page.tsx` resolves params as Promise (`await props.params`), calls `getTenantById`, and delegates rendering to `TenantDetailClient.tsx`.

## Inventory & Stock Management Patterns (New — 2026-09-10)
- **Location**: Actions in `app/src/app/actions/inventory.ts`, UI in `app/src/app/(dashboard)/inventory/`.
- **Atomic Double-Entry**: Every stock change must atomically update `WarehouseStock.quantity`, `Product.stockQty`, and append to `StockMovement` within a `prisma.$transaction`.
- **Zero-Friction Auto-Provisioning**: `ensureDefaultWarehouse(tenantId)` creates a default facility (`WH-MAIN`) on demand and links existing products, preventing unhandled empty states.
- **Inter-Depot Transfers**: Source depot is validated for sufficient balance before executing decrement/increment operations.

## Data Patterns
- **Multi-tenancy**: Use `tenantId` in all queries, including updates/deletes by id. Prisma bypasses Supabase RLS, so this filter is the only isolation.
- **Server Actions**: All CRUD operations use Next.js Server Actions.
  - Pattern: `getAll()`, `getById(id)`, `create(data)`, `update(id, data)`, `deleteById(id)`
- **Supabase Client**: Only for Auth (`supabase.auth.*`). Never query tables with `supabase.from(...)` (guarded by `data-path.test.ts`); screens that want snake_case rows use `toRow`/`toRows` from `src/lib/pg-row.ts`.
- **Prisma Client**: Use the singleton from `src/lib/prisma.ts` (uses `@prisma/adapter-pg`).
- **TypeScript Interfaces**: Defined at the top of each actions file.
  - Optional fields use `?` — keep strict only for required DB `NOT NULL` fields.

## API Route Patterns (Critical — 2026-04-08)
- All API routes that touch the database MUST include at the top of the file:
  ```typescript
  export const dynamic = "force-dynamic";
  ```
- Without this, `npm run build` fails with `DATABASE_URL is missing` during static analysis.
- Applied to: `/api/invoices/[id]/pdf/route.ts`.
- Apply to ALL future dynamic DB-touching routes.

## Bulk Data Patterns
- **CSV Processing**: Use `papaparse` for client-side parsing/generation.
- **Batch Operations**: Server actions for `import` use Prisma `createMany` (tenant-scoped, after `assertWithinLimit`).
- **UI Integration**: `Import` (file input) and `Export` (generate & download) buttons standardized in module list headers.

## Git & Deployment Patterns
- **Branch**: Single `main` branch (MVP stage). A push to `main` deploys to Vercel production (project `genesoftdev`, live at genesoftinfotech.com) and runs GitHub Actions CI.
- **Remote**: `https://github.com/surajmagar1993/genesoft-erp.git`
- **Secrets**: Never commit them — `.env` and `.env.*` are gitignored (`app/temp.env*` slipped in once and must be rotated). Tenant credentials stored in the DB go through `sealSecret()`/`openSecret()`.
- **DATABASE_URL**: Supabase cloud endpoint (pooler 6543 on Vercel); `DIRECT_URL` (5432) for Prisma tooling. Never `db push`/`migrate dev` against the shared DB; changes are migrations in `app/prisma/migrations` applied with `prisma migrate deploy`.
- **Vercel Env**: Managed in the Vercel project (`vercel env`); the list of variables is in `app/README.md`.
- **Commit Style**: `feat:`, `fix:`, `chore:` prefixes with descriptive body.

---

## Patterns added Oct–Nov 2026 (summary; full rules in `CLAUDE.md`)
- **Role helpers + module**: every action file declares `const MODULE = "<module>"` and calls `getTenantId(MODULE)` / `getTenantWriterId` / `getTenantManagerId` / `getTenantAdminId`.
- **Referenced ids**: `assertTenantRefs(tenantId, {...})` before writing; ids from URLs checked with `isUuid()` / `isRecordId()` (cuid tables).
- **Errors to the user**: `safeAction()` wrapper; plain `throw new Error("…")` is shown as written, everything else is reported to System Logs. Side-step failures use `reportCaught()`.
- **Ledger**: any change to invoices, credit notes, refunds, payments, bills or payroll calls `postToLedger(tenantId, { kind, id })`.
- **Tenant settings**: change only via `patchTenantSettings` / `lockTenantSettings` / `updateTeam`; the browser gets `settingsForScreens` keys only.
- **Plan limits**: `assertWithinLimit(tenantId, kind)` before creating users, contacts, invoices, warehouses.
- **Confirmations**: the shared in-app confirm dialog, never `window.confirm()`; placeholders are instructions (lint blocks both).
- **Modals**: `Dialog` / `AlertDialog` / `Sheet` from `components/ui` (native `<dialog>` + `showModal()`, CSS animations); never a hand-made `fixed inset-0` overlay.
- **Tabs and rows**: a `TabsList` scrolls sideways, never `grid grid-cols-N` or `flex-wrap`; rows of buttons use `flex-wrap` so nothing runs off a phone screen.
- **Light/dark**: follows the device in the app and on the website; no toggle, never call `setTheme`.
- **Database grants**: never `GRANT` tables to `anon`/`authenticated`; the browser never queries tables (only `SELECT` on `profiles` and `support_messages`, under RLS).
- **Tests**: unit `*.test.ts`, whole flows `*.int.test.ts` on PGlite; add one when a money or data flow changes.
- **Period lock**: before creating, editing, deleting, voiding or changing the status of a dated money document call `assertOpenPeriod(tenantId, newDate, oldDate…)` (`src/lib/period-lock.ts`); typed dates are their UTC-midnight day, timestamps the business's own day.
- **Self-service vs Full HR**: HR lifecycle actions are Full HR (`getTenantManagerId("hr")` + plan part `lifecycle`); My Space actions find the caller's own record with `findOwnEmployeeId` and also check the plan includes `hr`.
- **No main client inside a transaction**: read tenant settings, currency, time zone before `$transaction` (or with `tx`); the one-connection test database hangs otherwise.
