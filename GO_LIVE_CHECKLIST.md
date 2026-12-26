# Go-live & migration checklist

Owner: **Genesoft Infotech** · Domain: **genesoftinfotech.com**
Live since 2026-12-27 on Vercel (project `genesoftdev`) + Supabase + Resend. When moving to the final
domain or a single hosting platform, update every place below. Nothing in the code hardcodes the testing
domain: links come from `NEXT_PUBLIC_SITE_URL` (`src/lib/app-url.ts`).

## 1. Domain switch to genesoftinfotech.com
- [x] DNS (2026-12-27): genesoftinfotech.com uses Vercel's nameservers (ns1/ns2.vercel-dns.com), www redirects to it. Mail, webmail and cPanel still point to the GoDaddy hosting (118.139.183.180), so keep that hosting. Its shared mail certificate expires 2027-01-30: check that it renewed. To go back: ns67/ns68.domaincontrol.com.
- [x] `NEXT_PUBLIC_SITE_URL` = https://genesoftinfotech.com on Production (2026-12-27); Preview and Development keep the test address so they aren't indexed.
- [x] (2026-12-27) Supabase → Auth: set `site_url` to https://genesoftinfotech.com in `app/supabase/config.toml` (the redirect list already includes the domain) and `supabase config push` from `app/`. Email logos follow `{{ .SiteURL }}`, so they move with it.
- [ ] Razorpay webhook URL → `<site>/api/webhooks/razorpay` (event `order.paid`).
- [ ] WhatsApp (Meta) webhook URL → `<site>/api/webhooks/whatsapp` (only if WhatsApp is switched back on).
- [x] Cloudflare Turnstile (2026-12-27): on, Production only (`TURNSTILE_SECRET_KEY`); the widget allows genesoftinfotech.com, genesoftdev.vercel.app and localhost.
- [ ] Indexing: only genesoftinfotech.com is indexed (`src/lib/indexing.ts`); check robots/sitemap on the final domain.
- [ ] Resend: sender domain is already `genesoftinfotech.com` (`RESEND_DOMAIN`). Keep it verified.

## 2. Leaving Vercel (single platform)
- [ ] Functions run in `bom1` (Mumbai, next to the database); pick a nearby region elsewhere.
- [ ] Rate limits are kept in memory per instance (`src/lib/rate-limit.ts`); fine on one server, per-instance on many.
- [ ] Daily job: `app/vercel.json` cron is Vercel-only. Elsewhere, call `GET <site>/api/cron/workflows`
      once a day with header `Authorization: Bearer $CRON_SECRET`.
- [ ] Copy every env var (see `app/README.md`). Keep `ENCRYPTION_KEY` **identical** or stored secrets become unreadable.
- [ ] Database: Supabase Postgres + Auth stay unless you also migrate them (then: auth users, RLS policies,
      `app/*.sql` hardening scripts, storage).

## 3. Before real customers
- [ ] Rotate the credentials that were committed in old git history (`temp.env*`): Supabase DB password,
      Resend key, Razorpay keys/webhook secret.
- [ ] Switch Razorpay from test to live keys (Razorpay is the only gateway; turn on international cards in the Razorpay account).
- [x] Genesoft's GSTIN on subscription receipts (2026-12-27, `PLATFORM.gstin`).
- [x] Domain renewal for genesoftinfotech.com: renewed by the owner 2026-11-16, registry expiry now 2027-12-05 (GoDaddy). Turn auto-renew on, or renew again before then.
- [x] Nightly encrypted backup of the database and uploaded files on the owner's computer (2026-12-27; user timer `genesoft-backup`, 02:30, kept 30 days; restore tested: 162 of 162 tables match). `ENCRYPTION_KEY` isn't in it: keep it in a password manager, or stored credentials can't be read after a restore.
- [ ] A second backup copy away from that computer, and later Supabase Pro (daily backups) / a separate production database.
- [ ] Legal review of the website legal pages (IT Rental Terms now have the owner's rules, 2026-11-14; WhatsApp/own-email-server lines removed from Terms, Privacy and DPA).
- [ ] Publish IT Rental Terms in Super Admin → Website → Pages (draft-only until then: hidden from the footer and sitemap).
- [ ] Welcome email: one live test from hello@genesoftinfotech.com.
- [ ] Admin → Security: **turn on "Require 2FA for admins"** (`enforce2FA`) at go-live (owner's decision 2026-11-14; left off while testing because the browser tests sign in with the Fixo admin). Every ADMIN and SUPER_ADMIN then sets up an authenticator app on the next sign-in. The 30-minute idle timeout is already on for everyone.
- [x] Thin modules (Manufacturing, Batch & serial, Performance & training, Recruitment, RFQ, Budgets, Report builder): switched off for launch (owner's decision 2026-11-14; code and data kept, `NEXT_PUBLIC_ENABLE_PARKED_MODULES`).
- [ ] Existing test workspaces: Finance → General Ledger → "Rebuild ledger" once.
- [ ] Optional: drop the unused `pos_sessions` table.

## 4. Countries & tax (what's live)
- Signup countries: India, UAE, Saudi Arabia, UK, US, Australia, plus **Other** (business sets its tax name/rates in Settings).
- Documents use basic tax only: India GST (CGST+SGST / IGST), VAT/GST/sales tax elsewhere, ZATCA phase 1 QR in Saudi Arabia.
- **Tax Summary** (Finance) gives the period figures to file manually.
- Government-filing modules (GST returns, TDS, e-way bills, VAT 201, ZATCA phase 2, MTD, BAS, 1099) are hidden.
  Turn on with `NEXT_PUBLIC_ENABLE_COMPLIANCE_MODULES=true` only once they're connected to the official APIs.

## 5. Mobile app (planned)
Server actions can't be called from a mobile app. Plan:
1. Add a versioned REST API (`app/src/app/api/v1/...`) with route handlers that authenticate the Supabase
   JWT (`Authorization: Bearer`), then call the same server logic in `src/lib` (tenant-tax, plan-change,
   workflow-engine, …) so web and mobile share rules.
2. Build the app with React Native / Expo + `@supabase/supabase-js` for sign-in.
3. Start with read + simple create flows (contacts, invoices, attendance), then expand.
Keep new business logic in `src/lib` (not inside page components or actions) so it stays reusable.
