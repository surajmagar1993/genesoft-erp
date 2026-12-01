# Phase 3 plan: Forms (from ZOHO_COMPARISON.md)

> **Written:** 2026-12-01 | **Status:** done 2026-12-01 (Steps 0–6; migrations 13–16) | Comparison: `ZOHO_COMPARISON.md` Part 3 | Phase 1: `PHASE1_PLAN.md`, Phase 2: `PHASE2_PLAN.md` (both done)

## Owner decisions (2026-12-01)
- **Salesperson:** picked from the business's team members (signed-in users of that business), on invoices, quotes and orders. No separate salesperson list, no HR dependency.
- **Discount on each line:** percent or fixed amount per line, taken off before tax, on invoices, quotes and orders. The document discount stays and comes off after line discounts, before tax.
- **Payment terms:** Due on receipt, Net 15 / 30 / 45 / 60, Due end of month, Due end of next month, Custom. The customer's saved terms fill in first, then the business default; the due date is worked out and can still be changed by hand (terms then show Custom).
- **Attachments:** invoices, quotes, orders and bills; private files, up to 5 per document, 4 MB each (PDF, images, Word/Excel); when sending by email the user ticks whether to include them.

## Goal
Making a document is fast and safe: terms set the due date, the salesperson and line discounts are recorded, nothing typed is lost by leaving the page, "Save and send" does both in one go, and supporting files stay with the document.

## Rules that apply throughout
- Same as Phases 1–2: tenant checks on every id, `assertTenantRefs` for referenced ids, writers `getTenantWriterId(MODULE)`.
- **Every migration is shown to the owner before it is applied to the shared database**, existing data kept (new columns nullable or with defaults that change no saved total).
- Money: tax is recomputed on the server (`invoice-input.ts`, `gst-engine.ts`), `roundMoney()`, saved totals shown (never a browser recount). A change to line maths gets integration tests through invoice → ledger → Tax Summary → PDF, and quote → order → invoice conversions keep line discounts.
- Old documents (no line discount, no terms, no salesperson) look and add up exactly as before.

## Steps (each one is its own commit, checked in the browser, pushed with the owner's OK)

### Step 0: Audit ✅ done 2026-12-01
> Found: the invoice form didn't wait for its save and always went back to the list (a failed save lost the page; the new invoice never opened). Invoices have an unused `payment_terms` column and lines an unused `discount`; quote/order lines have no discount; contacts have no payment terms; no salesperson, attachments or leave warning anywhere.
- Read the invoice, quote, order, bill and credit note forms and their save actions; note the shared pieces and what each step touches (notes in this file).

### Step 1: Unsaved-changes warning and Save and send (no migration) ✅ done 2026-12-01
> Built: `useUnsavedChanges(value)` (`src/hooks/use-unsaved-changes.ts`): starting point taken at the first key/pointer/input, so values a form fills in while loading don't count; warns on tab close/reload and on in-app links (capture-phase click on `a[href]`, in-app "Leave without saving?" dialog), `leave(href)` for Back/Cancel. Not caught: the browser's Back button (no App Router API). On invoice, quote, order, bill, credit note, customer and item forms. "Save and send" (disabled until the customer has an email) on invoices, quotes and orders, new and edit: saves, then `sendInvoiceEmail` / `sendQuoteEmail` / `sendOrderEmail`; a failed send says "Saved, but not sent". Saving an invoice now waits, shows "Saving…", and opens the invoice. Browser: guard dialog, Stay and Leave checked as Fixo (nothing saved).
- One shared hook: warns before leaving a form with changes (browser close/reload and in-app links), off after a successful save.
- On invoice, quote, order, bill, credit note, customer and item forms.
- "Save and send" on invoices, quotes and orders: saves, then opens the existing email send for the saved document (draft invoices are issued through `issueDraftInvoice` as today).

### Step 2: Payment terms (migration) ✅ done 2026-12-01 (migration `13_contact_payment_terms` applied to the shared DB with the owner's OK)
> Built: `src/lib/payment-terms.ts` (`PAYMENT_TERMS`, `dueDateFor`, `termsForDates`, `parsePaymentTerms`; unit tests incl. month ends and leap years). Customer form "Payment terms" (Business default or a term; `contacts.payment_terms`). Business default in Sales → Invoices → Templates (`invoice_design.defaultPaymentTerms`, no migration). Invoice form: Terms between the dates (customer's terms, else the business default; date change moves the due date; a typed due date → Custom); `invoices.payment_terms` saves the code (was always "Due on receipt"); the printed label prefers the saved terms while they match the dates (`paymentTermsLabel`). Also fixed: the Customer Group select on the customer form showed no text (labels now given directly). Integration test in `invoice-standard.int.test.ts`. Quotes/orders keep their own Valid until / Expected date (no terms).
- `contacts.payment_terms`; business default in `settings` (Settings → company or sales preferences).
- Pure `dueDateFor(terms, invoiceDate)` in `src/lib` with unit tests (end of month, leap years, Custom).
- Invoice form: Terms select next to the dates; picking a customer fills their terms; changing the date or terms moves the due date; typing a due date switches to Custom. `invoices.payment_terms` saved; `paymentTermsLabel` prefers the saved terms.
- Customer form: default terms.

### Step 3: Salesperson (migration) — ✅ done 2026-12-01 (migration `14_document_salesperson` applied with the owner's OK; live)
> Built: `salesperson_id` (profiles, `ON DELETE SET NULL`, indexed with tenant) on invoices, quotes and sales orders; checked with `assertTenantRefs({ user })` (a member of this business). `getSalespeople(keepId)` (`actions/sales/salespeople.ts`) lists active members plus the one already on a document; `SalespersonSelect` on the three forms; carried by quote → order → invoice and quote → invoice; shown under the amounts on the invoice, quote and order pages (`salesperson_name`), not printed. Integration test `salesperson.int.test.ts`. The list filter by salesperson moves to Phase 4 (sales by salesperson report).
- `salesperson_id` (profile uuid) on invoices, quotes and sales orders; checked on the server as an active member of the business.
- Picker on the three forms; carried by quote → order → invoice; shown on the document and as a list filter.

### Step 4: Discount on each line (migration) — ✅ done 2026-12-01 (migration `15_line_discounts` applied with the owner's OK; live)
> Built: `lineDiscountAmount`/`lineNetAmount` and a `PricedLine` (qty, price, own discount) in `gst-engine.ts`; tax on the line after its discount, then the document discount shared over the lines' net values (`invoiceDiscountFraction`), subtotal = lines after their own discounts. Same in `documentTotals` (quotes/orders, `line_total` after the discount), `buildInvoiceLines` (conversions carry the discount), invoice save/update (`discount` + `discount_type` per line, checked in `documentLinesError`), Tax Summary, the Standard layout (Amount after the discount, "Discount: 10% (…)" under the item, screen and PDF, India and Saudi), the other four layouts and their PDF. `LineDiscountInput` on the invoice, quote and order forms. Found and fixed: quote/order line tax rates and the invoice VAT rate were 2 decimals, so 8.875% became 8.88% and an order made from a quote taxed at the wrong rate (now 3 decimals). Tests: `line-discount.test.ts`, `line-discount.int.test.ts` (IN in-state/out-of-state, SA, US: invoice, journal, Tax Summary, printed lines, PDFs, edit, quote → order → invoice).
- `discount` + `discount_type` on invoice, quote and order lines (invoice lines already have `discount`).
- Line maths in `gst-engine.ts` / `documentTotals` and `invoice-input.ts`: line amount = qty × price − line discount, then the document discount, then tax. Ledger, Tax Summary, PDF/templates, recurring invoices and conversions follow.
- Integration tests: every country case with a line discount; old documents unchanged.

### Step 5: Attachments (migration) — ✅ done 2026-12-01 (migration `16_document_attachments` applied with the owner's OK; live)
> Built: `document_attachments` (tenant, doc kind INVOICE/QUOTE/ORDER/BILL + id, file, type, size, send_with_email; RLS on). Rules in `src/lib/attachments.ts` (type from the bytes: PDF, PNG/JPG/WebP, Word/Excel; ≤ 5 per document, 4 MB each); actions in `src/app/actions/attachments.ts` (Sales or Finance access by kind; writers attach/delete/tick, viewers download through 2-minute signed links; document and attachment tenant-checked; a race past 5 gives way). Files in `site-private/tenant-docs/<tenantId>/`; removed with their document (`removeDocumentAttachments`) and in workspace purge. "Send with email" per file instead of a send dialog: ticked files go with the invoice, quote and order emails (read before a draft is issued, so a failure sends nothing). `AttachmentsCard` on the invoice, quote, order and bill pages. Tests: `attachments.test.ts`, `attachments.int.test.ts` (storage in memory).
- `document_attachments` table (tenant, document kind + id, file path, name, size, type, uploaded by). Files in the private bucket under `tenant-docs/<tenantId>/`, checked by bytes, signed download links.
- Attach/remove on the document view (writers), list of files; "Include attachments" tick in the send dialog; deleted with the document and in workspace purge.

### Step 6: Check everything ✅ done 2026-12-01 (Phase 3 complete)
> tsc, lint, 218 unit + 222 integration tests. Axe WCAG 2.2 A/AA sweep of 12 changed pages (invoice new/view/edit, quote and order new, bill new, credit note new, customer new/edit, item edit, invoice templates, delivery challans) in light and dark at 1366/1024/768/390 (96 checks): fixed the line discount switch squeezed at 1024/768 (invoice lines now 8 columns, discount two), the Standard invoice's white page narrower than its table in dark mode (`min-w-fit`), and the list tick box too close to its row link (WCAG 2.5.8); rerun clean, no sideways scroll. Chrome as Fixo: leave warning, terms, salesperson, line discounts, attachments (attached, downloaded under its name, deleted). Not tried for real: emails (they would reach Fixo's customers).
- `tsc`, lint, unit + integration tests; axe sweep of changed pages light/dark at 1366/1024/768/390; Chrome check as Fixo.
