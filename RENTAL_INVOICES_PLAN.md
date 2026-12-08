# Rentals as rental invoices: redesign plan

> Owner request 2026-12-07: "Redesign the whole thing to rental invoices rather than rental agreements. The rental invoice should have all the items' serial numbers mentioned if available." Owner answered Step 0 the same day (below). Plan only: no code until the owner says start.

## Why

Today a rental is a **rental agreement**, a side record with one asset per pop-up, billed later by "Convert to invoice". A client who takes 20 laptops of the same model needs 20 separate picks, and the invoice it produces lists no serial numbers. The agreement also lives outside the normal sales flow: its deposit never reaches the accounts, and it has its own list, numbering and print.

After the redesign, **a rental is billed and tracked through the rental invoice itself**. It is a real invoice in every way: same numbering, tax, accounts entry, customer statement, PDF, email, payments, credit notes and Tally export. Its lines also say which units went out, by serial number.

## What stays, what goes

| Today | After |
|---|---|
| Rental assets (`rental_assets`: one row per unit, with serial number, rates, condition, status) | **Stays** as the register of rentable units ("Rental fleet"). |
| Rental agreements, agreement items, returns (`rental_agreements`, `rental_agreement_items`, `rental_returns`) | **Replaced** by rental invoices, units-on-hire records and return records (below). The live database holds only Fixo test data (7 units, 4 agreements, 1 return; checked 2026-12-07), so there is nothing real to migrate. |
| "Convert agreement to invoice" | **Gone**: the rental invoice is the bill. |
| Security deposit as a number on the agreement, never in the accounts | **Becomes a real deposit**: received into a "Security deposits held" liability account and refunded or kept against charges, with ledger entries. |
| One asset per agreement pop-up | **Full-page form like the invoice form**: many lines, quantity per line, serial numbers picked or scanned. |

## How it works for the user

### 1. New rental invoice (full page, laid out like the invoice form)
1. **Customer & details:** customer, invoice date, payment terms, place of supply (India), **rental period**: choose **Month**, **Week** or **Custom** (any from–to dates). Month and Week fill the end date from the start date; Custom takes both dates. Rent is billed **in advance** for the whole period.
2. **Items:** each line is a model (see "Where serial numbers come from" below), for example "Laptop i5 16 GB". It has a **quantity**, a **rate for the period** (per month, per week or per day for Custom), tax and amount.
   - **Serial numbers are chosen automatically**: typing 20 takes 20 free units of that model that have serial numbers, shown as chips "A101 · A102 · … · A120". Remove a chip to swap that unit for another, or **scan or type a serial** to add it. The quantity always equals the number of units picked.
   - If the business has fewer free units than the quantity, the line says how many are free.
   - Units without a serial number show their asset code.
3. **Notes & terms:** the rental terms (default text from Settings), notes.
4. **Summary column** (stays in view, as on invoices): subtotal, tax, total, security deposit to collect, Save / Save and send.

### 2. The rental invoice on screen, PDF and email
- **Serial numbers go in the item description** (owner decision 9). Every layout (Standard India, Standard Saudi bilingual, Modern, Minimalist, Creative) prints each rental line's description as:
  `Laptop i5 16 GB` / `1 Dec 2026 to 31 Dec 2026` / `S/N: A101, A102, A103 … A120`, with all serials, wrapped, nothing cut off. The same text goes in the PDF, the email and the customer portal.
- **Runs of serials are shortened**: serials that follow on with the same prefix print as a range, `S/N: SN1000–SN1019 (20)`. Serials that don't follow on are listed one by one. Without this, 20 serials take about 8 lines in the Standard layout's narrow description column (measured 2026-12-07).
- The header shows "Rental period 1 Dec – 31 Dec 2026". The title stays "Tax Invoice" (no new document type for GST); an optional subtitle reads "Rental".
- India: SAC 9973 on rental lines, as today. Other countries: their own tax and no SAC.

### Where serial numbers come from (owner decision 3)
Checked in the live database and code 2026-12-07. Serial numbers live in three places today:
- **Rental units** (`rental_assets.serial_number`): one per unit, made by hand or from an item.
- **Inventory items** (`products.model_no` and `products.serial_no`): each item has one Model number and one Serial number field. A business may enter 20 laptops as **20 items that share a model number**, each with its own serial.
- **Batch & serial** (`product_serials`): many serials under one item, in the parked Inventory → Batch & serial module (switched off, 0 rows).

**A model** in the rental form is therefore:
- the **Model number** when items share one (all 20 items with model "Latitude 5420" make one model),
- else the item itself (an item with stock 20 and serials in Batch & serial),
- else rental units with the same name.

**Picking serials for a quantity** takes free units in this order:
1. Rental units already made for the model that are free and have a serial (by asset code).
2. Inventory items of that model number with a serial number and stock, not yet a rental unit: a rental unit is made from each, carrying its serial, in the same transaction (as "rental from items" does today).
3. Serials of the item in Batch & serial, if that module is on: each becomes a rental unit with that serial.
4. Units with no serial anywhere, last: they print their asset code and the line says "no serial recorded". This keeps the "if available" rule.

If fewer free units exist than the quantity, the line says how many are free and the invoice can't be issued until the quantity matches.

### 3. Screens (Sales → Rentals)
- **Rental invoices**: list and open invoice side by side, like Invoices (`DocumentWorkspace`). Views: All, On rent, Due back, Overdue return, Unpaid, Closed. Actions on an open one: Record payment, Send, PDF, **Receive units back**, **Bill next period**, **Collect / refund deposit**, More.
- **Units on rent**: what each customer has right now, by model and serial, since when and until when. Returns can be started from here too.
- **Rental fleet**: the units register (today's Asset fleet), with **Add units in bulk**: choose a model, a quantity and paste or upload a list of serial numbers.
- Rental invoices also appear in **Sales → Invoices** with a "Rental" view, since they are invoices.

### 4. Long rentals: the next period
- A rental invoice that sends units out opens a **hire** for each unit. While units are out, **Bill next period** makes the next rental invoice for the same customer, the units still out and their serials, for the next month or period, without moving stock again.
- **Billing schedule** per rental (month, week or the same custom length): the daily job makes the next period's invoice as a **draft to check** (owner decision 5), as recurring bills do. It is never sent unchecked.

### 5. Returns (several units at once)
- **Receive units back**: tick or scan the serials coming back (all or some). Set one condition for all of them, then change it only for the damaged ones.
- Units come back into stock. Damaged units go to maintenance, and the rest are free to rent again.
- **Charges at return**: late fee and damage charge go on a **charges invoice** (normal tax invoice: 18% GST with SAC 9973 in India, as decided 2026-12-07; local rate elsewhere). Its lines list the serials concerned.
- **Early return**: rent is billed in advance and **no credit note is given for unused days** (owner decision 4). The return only stops the next period's invoice.
- When the last unit of a hire comes back, the rental shows "Returned" and the deposit is ready to settle.

### 6. Deposits
- **Collect deposit** records money received against a **"Security deposits held"** liability account (not income), with a receipt.
- **Settle** at the end:
  - refund it in full or in part (payment out);
  - or keep it against the charges invoice and any unpaid rent (applied like a credit);
  - or both.
- All of it posts to the ledger, so trial balance, reports and the Tally export see it.

## Long invoices: how the next page continues (checked 2026-12-07)

A 40-line invoice with 20 serials per line was rendered to PDF in the Standard and Modern layouts (7 and 9 pages):

| What | Standard (default) | Modern / Minimalist / Creative |
|---|---|---|
| A line split across two pages | Never (each row is kept whole) | **Yes**: a line's serials can start on one page and finish on the next |
| Column headings on page 2 onwards | **Missing**: the table just continues | **Missing** |
| Invoice number on page 2 onwards | **Missing** (only "Powered by" and the page number) | Page "2 of 9" only |
| Totals block | **Split**: Sub total and tax on one page, Total and Balance due on the next | Kept together |
| Amount formatting | 1,500.00 | **1500.00** (no thousands separator) |

Fixes, part of Step 3, for **all invoices** (not only rental):
- A slim **continuation header** on every page after the first: business name, `Tax Invoice INV-… (continued)` and `Page 2 of 7`.
- The **column headings repeat** on each page the item table runs onto.
- **Every line is kept whole** on one page, in every layout. A single line too tall for a page, such as 200 serials, is the only one allowed to break.
- **Totals, amount in words, bank details and signature are kept together** on the last page.
- The Modern, Minimalist and Creative PDFs format amounts like the Standard one.
- Browser **Print** from the invoice screen does the same: headings repeat (`thead` as a table header group) and rows don't split (`break-inside: avoid`).
- A test renders a 40-line invoice and checks the page count, that headings appear on every page and that no line is split.

## Data model (one migration, applied only after approval)

- `invoices.kind`: `STANDARD` | `RENTAL` | `RENTAL_CHARGES` (default STANDARD), plus `rental_from`, `rental_to` and `rental_period` (`MONTH` | `WEEK` | `CUSTOM`) on rental invoices.
- **Separate numbering for rental invoices** (owner decision 1): own series, for example `RNT-2026-27-0001` (prefix and digits in Settings, within GST's 16-character limit). Charges invoices use the same rental series. `nextInvoiceNumber` gains a series argument.
- `invoice_line_units` (new): one row per unit on a rental line. Columns: invoice line, rental unit (`rental_assets.id`), and the **serial number and asset code as printed** (kept as issued, so a later edit of the unit doesn't change an old invoice).
- `rental_hires` (new): one row per unit out with a customer. Columns: unit, customer, the invoice that sent it out, out date, expected return, returned date, return condition, return notes, the charges invoice if any.
- `rental_deposits` (new): customer, the rental invoice it belongs to, amount, received / refunded / kept, with its own journal kinds (`rentalDeposit`, `rentalDepositRefund`), and a Tally voucher mapping (Receipt / Payment against the deposits ledger).
- `rental_assets` keeps its columns; `serial_number` becomes unique per business when set.
- Drop `rental_agreements`, `rental_agreement_items` and `rental_returns` in a **later** migration, after the Fixo test rows are removed and the new screens are live.

## Rules the code must keep (from CLAUDE.md)
- **Stock:** rental lines must never go through the sale stock deduction (`syncInvoiceStock`). Units leave stock when a rental invoice is issued and come back at the return, through `moveRentalStock`, keyed by the invoice number instead of the agreement number.
- **Money documents:** each rental invoice, charges invoice, credit note and deposit runs the document, customer statement, journal and stock in **one transaction**. Each also checks the period lock (`assertOpenPeriod`) and the invoice limit (`planLimitError`).
- **Double booking:** a unit can be on one open hire only. This is enforced with a status condition, as today, so two invoices saved at the same moment can't send out the same serial.
- **Editing:** a draft can be edited freely. Once issued, changing units or period goes through a credit note and a new invoice, as for any issued invoice.
- **Countries:** tax follows the business's country; India-only terms (SAC, GST) only when `regime.mode === "IN_GST"`. Extend `countries-tax.int.test.ts` with a rental invoice in every signup country.
- **Plan:** still the Rentals part of the plan (Pro and Enterprise); `assertPlanFeature(tenantId, "rentals")` on every action.
- **Access:** Sales module rights, as invoices: writers create and send, managers void, delete and refund deposits.

## Steps

| Step | What | Done when |
|---|---|---|
| **0** | Owner answers the decisions below | Answers written into this file |
| **1** ✅ done and live 2026-12-07 (d976f67, migration 32 applied; deposits table only, their logic is Step 6; actions with plan/module checks come with the screens in Step 2) | Migration: `invoices.kind` and the rental period fields, `invoice_line_units`, `rental_hires`, `rental_deposits`. Server library `src/lib/rental-invoices.ts` (issue, send units out, next period, return, charges, deposits) with integration tests | Shown to the owner before `migrate deploy`; tests for 20-unit invoice, double booking, partial return, next period, deposits, every country |
| **2** ✅ done 2026-12-07 (browser check passed on Fixo: RNT-2026-27-0001, 20 ThinkPads TP-E14-G5 on one line as `S/N: PF4X2101–PF4X2120 (20)`, issued: 20 units rented, 20 stock movements, one journal; axe not run, the CDN script was blocked, labels checked instead) | New rental invoice form (full page, like the invoice form): Month / Week / Custom period, lines with quantity, automatic serials from rental units, items sharing a model number and Batch & serial, serial chips, scan field, free-unit counts, summary column, unsaved-changes guard | Browser check on Fixo: 20 items with the same model number and their own serials go on one line, serials picked automatically, saved and issued |
| **3** ✅ done 2026-12-07 (rental lines print name, period and serials on their own lines in every layout and both PDFs; PDFs: continuation line, repeated headings, whole lines, totals together, Standard amount format in the other layouts; Print keeps rows whole; `invoice-long-pdf.test.ts`, CI installs pdftotext) | Serial numbers in the item description on every layout, the PDF (India and Saudi samples), email and customer portal, runs shortened to ranges; the long-invoice fixes (continuation header, repeated headings, whole lines, totals kept together) for all invoices | PDF of a 40-line invoice: headings on every page, no line split, totals together |
| **4** ✅ done 2026-12-07 (browser check on Fixo: RNT-2026-27-0001 shows its 20 units with the customer, Units on rent lists them, Rental view in Sales → Invoices, 2 projector units added in bulk; axe not run, labels checked instead; Receive units back is Step 5) | Rental invoices screen (list and detail), Units on rent, Rental fleet with bulk add/import of serials; "Rental" view in Sales → Invoices | Screens match the invoice screens; axe clean |
| **5** ✅ done 2026-12-07 (browser check on Fixo: one ThinkPad scanned back Damaged with a 2,500 damage charge → RNT-2026-27-0003 Rental charges 2,950 with SAC 9973 and 9%+9% GST, unit to maintenance) | Returns: several units at once, condition per unit, charges invoice; an early return stops the next period (no credit note) | Partial and full returns tested; stock and fleet statuses right |
| **6** ✅ done 2026-12-08 (no migration; browser check on Fixo: ₹10,000 deposit by bank on RNT-2026-27-0001, ₹2,950 kept against charges RNT-2026-27-0003 which shows Paid, ₹7,050 still held; tests cover refund, delete, trial balance, ledger rebuild and Tally) | Deposits: collect, refund, keep against charges; ledger and Tally export | Trial balance and Tally export include deposits |
| **7** ✅ done 2026-12-08 (`runDueRentalPeriods` in `src/lib/rental-schedule.ts`, daily job; delivery note page; test `rental-schedule.int.test.ts`; browser check on Fixo: delivery note for RNT-2026-27-0001 lists its 20 serials) | Next period and the billing schedule (month, week or custom; drafts from the daily job). Optional delivery note listing serials for the customer to sign | A 3-month hire produces 3 draft invoices with the same serials |
| **8** ✅ code done 2026-12-08 (migration 33 written, to apply with the owner's OK; old agreement screens, actions, overdue job and tests removed; Rentals is the units register; `/erp/rentals`, menu text and the Professional plan bullet describe rental invoices) | Delete the Fixo test agreements, then remove the old agreement screens and tables, update the `/erp/rentals` page text, plan feature bullet, CLAUDE.md, tests, code review, browser checks | Everything pushed with CI green |

Each step: tsc, lint, unit and integration tests, axe, Chrome check on Fixo, code review (high), then docs and memory.

## Step 0: owner decisions (2026-12-07)

1. **Numbering:** rental invoices have **their own series**, separate from other invoices.
2. **Billing period:** **Month, Week or Custom** dates, chosen on each rental invoice.
3. **Serial numbers:** chosen **automatically** when a model is added, from the inventory: items sharing a model number with their own serials, Batch & serial, and rental units. Picks can be swapped, and units without a serial come last.
4. **Billing time:** **in advance**; **no credit note** for an early return.
5. **Schedule:** the next period's invoice is made as a **draft to check**.
6. **Deposits:** tracked in the books, in a "Security deposits held" account.
7. **Old agreements:** the Fixo test agreements are deleted.
8. **Delivery note:** optional (Step 7).
9. **Serial numbers in the item description** on the invoice.
10. **Long invoices** must continue cleanly onto the next page (see "Long invoices" above).
