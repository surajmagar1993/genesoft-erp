# Phase 7 plan: Accountant hand-off, starting with the Tally export

> **Written:** 2026-12-07 | **Status:** all steps done 2026-12-07 (migration 31 followed for lasting Tally names) | Why: the founder-pack buyer panel's top objection was "my CA uses Tally" (8 of 18) | Phases 1–6: `PHASE1_PLAN.md` … `PHASE6_PLAN.md` (done)

## Owner decisions (2026-12-07)
- **Who:** anyone with Finance **view** access can download (so a CA added as a view-only member can); every download goes in the activity log.
- **Detail:** **ledger entries only** (customer, sales, CGST/SGST/IGST, bank…), no stock items, so nothing has to be set up in Tally first.
- **Bill-wise:** **yes**. An invoice or bill is a "New Ref" under its number; payments, credit notes and vendor credits are "Agst Ref" to the document they settle, so Tally's outstandings match Genesoft.

## How it works
- Source: the general ledger's POSTED journals (`src/lib/ledger.ts`), already in the business's own currency and always balanced. One journal = one Tally voucher; nothing is recounted.
- Two TallyPrime XML files for a date range, imported in this order (Gateway of Tally → Import → Masters, then Import → Transactions):
  1. **Masters:** one ledger per account and per customer/supplier used, with its opening balance on the first day of the range (bill-wise for parties, by open document). Income and expense accounts open with this financial year's figures only; earlier years' profit goes into Retained Earnings.
  2. **Transactions:** Sales (invoices), Credit Note, Purchase (bills), Debit Note (vendor credits), Receipt / Payment / Contra (by cash and bank lines), Journal (the rest).
- Party lines: journal lines on Accounts Receivable / Payable carry the customer or supplier, so they go to that party's ledger (Sundry Debtors / Sundry Creditors). India: GSTIN, state and registration type on the party, GST duty heads on CGST/SGST/IGST ledgers.
- Ledger names are unique the way Tally needs them (case-insensitive): an account keeps its name, a customer whose name is already taken gets " (2)", " (3)"… worked out over the whole business, so the name stays the same in every month's export.
- Each voucher carries a fixed id from its source document (`REMOTEID`), so it is the same voucher every time it is exported.

## Steps
### Step 0: Plan ✅ 2026-12-07
### Step 1: Export engine and screen ✅ 2026-12-07
- `src/lib/tally-xml.ts` (pure: names, groups, voucher types, XML) + `src/lib/tally-export.ts` (reads the ledger).
- Download `GET /api/finance/tally-export?part=masters|vouchers&from=&to=` (session API, Finance VIEW, audited `TALLY_EXPORT`).
- Screen Finance → Export to Tally (`/finance/tally`): date range (default: this financial year to today), what will be exported (ledgers, vouchers by type, debits = credits check), the two downloads and the import steps for the CA.
- Tests: unit (XML, names, types) + integration (invoice, payment, credit note, bill, bill payment, expense, opening balances → files balance and refs match).
### Step 2: Check everything ✅ 2026-12-07
- tsc, lint, tests, axe on the new screen, Chrome as Fixo (download both files), docs.

## Known limits (said on the screen)
- A credit note used on a different invoice than the one it was raised against stays as its own bill in Tally (totals are right).
- Deleting a document in Genesoft after exporting doesn't delete it in Tally: re-import a period only after removing its vouchers in Tally.
- Fixed assets, loans and the like go to Tally's general groups (Current Assets / Liabilities); the CA can regroup them in Tally.
