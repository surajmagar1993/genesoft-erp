# Go-live & migration checklist

Owner: **Genesoft Infotech** · Domain: **genesoftinfotech.com**
Live since 2026-12-27 on Vercel (project `genesoftdev`) + Supabase + Resend. If the hosting ever
changes, update every place below. Nothing in the code hardcodes a domain: links come from `NEXT_PUBLIC_SITE_URL` (`src/lib/app-url.ts`).

## 1. Domain switch to genesoftinfotech.com
- [x] DNS (2026-12-27): genesoftinfotech.com uses Vercel's nameservers (ns1/ns2.vercel-dns.com), www redirects to it. Mail, webmail and cPanel still point to the GoDaddy hosting (118.139.183.180), so keep that hosting. Its shared mail certificate expires 2027-01-30: check that it renewed. To go back: ns67/ns68.domaincontrol.com.
- [x] `NEXT_PUBLIC_SITE_URL` = https://genesoftinfotech.com on Production (2026-12-27); Preview and Development keep the test address so they aren't indexed.
- [x] (2026-12-27) Supabase → Auth: set `site_url` to https://genesoftinfotech.com in `app/supabase/config.toml` (the redirect list already includes the domain) and `supabase config push` from `app/`. Email logos follow `{{ .SiteURL }}`, so they move with it.
- [ ] Razorpay webhook URL → `<site>/api/webhooks/razorpay` (event `order.paid`).
- [x] Cloudflare Turnstile (2026-12-27): on, Production only (`TURNSTILE_SECRET_KEY`); the widget allows genesoftinfotech.com, genesoftdev.vercel.app and localhost.
- [ ] Indexing: only genesoftinfotech.com is indexed (`src/lib/indexing.ts`); check robots/sitemap on the final domain.
- [x] Resend (2026-12-27: new key on Vercel and in Supabase SMTP, the owner tested email): sender domain is `genesoftinfotech.com` (`RESEND_DOMAIN`). Keep it verified.

## 2. Leaving Vercel (single platform)
- [ ] Functions run in `bom1` (Mumbai, next to the database); pick a nearby region elsewhere.
- [ ] Rate limits are kept in memory per instance (`src/lib/rate-limit.ts`); fine on one server, per-instance on many.
- [ ] Daily job: `app/vercel.json` cron is Vercel-only. Elsewhere, call `GET <site>/api/cron/workflows`
      once a day with header `Authorization: Bearer $CRON_SECRET`.
- [ ] Copy every env var (see `app/README.md`). Keep `ENCRYPTION_KEY` **identical** or stored secrets become unreadable.
- [ ] Database: Supabase Postgres + Auth stay unless you also migrate them (then: auth users, RLS policies,
      storage buckets: all in `app/prisma/access-rules.sql`, run after `prisma migrate deploy`).

## 3. Before real customers
- [ ] Rotate the credentials in old git history (the repo is public): Supabase DB password and Resend key done 2026-12-27. **Still to do: the Super Admin password and the Razorpay keys/webhook secret.**
- [ ] Switch Razorpay from test to live keys (Razorpay is the only gateway; turn on international cards in the Razorpay account).
- [x] Genesoft's GSTIN on subscription receipts (2026-12-27, `PLATFORM.gstin`).
- [x] Domain renewal for genesoftinfotech.com: renewed by the owner 2026-11-16, registry expiry now 2027-12-05 (GoDaddy). Turn auto-renew on, or renew again before then.
- [ ] Backups: **none running**. Owner's decision 2026-12-27: buy Supabase Pro (daily backups) later, before real customers. A nightly job on the owner's computer was built and restore-tested that day, then switched off (`systemctl --user enable --now genesoft-backup.timer` turns it back on); one copy from 2026-12-27 is kept. `ENCRYPTION_KEY` isn't in any database backup: keep it in a password manager.
- [ ] Legal review of the website legal pages (IT Rental Terms now have the owner's rules, 2026-11-14; WhatsApp/own-email-server lines removed from Terms, Privacy and DPA).
- [ ] Publish IT Rental Terms in Super Admin → Website → Pages (draft-only until then: hidden from the footer and sitemap).
- [ ] Welcome email: one live test from hello@genesoftinfotech.com.
- [ ] Admin → Security: **turn on "Require 2FA for admins"** (`enforce2FA`) at go-live (owner's decision 2026-11-14; left off while testing because the browser tests sign in with the Fixo admin). Every ADMIN and SUPER_ADMIN then sets up an authenticator app on the next sign-in. The 30-minute idle timeout is already on for everyone.
- [x] Thin modules: Manufacturing and Batches stay switched off (`NEXT_PUBLIC_ENABLE_PARKED_MODULES`); Performance & training and Recruitment were rebuilt and are on; RFQ, Budgets and the Report builder were deleted 2026-12-16.
- [ ] Existing test workspaces: Finance → General Ledger → "Rebuild ledger" once.
- [x] The unused `pos_sessions` table was dropped (migrations of 2026-11-13).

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
