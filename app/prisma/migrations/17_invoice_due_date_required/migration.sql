-- Every invoice has a due date (owner decision 2026-12-01): an invoice saved without one was "Due on receipt",
-- so it is due on its invoice date. Fills the empty ones (4 on the shared database when written), then requires it,
-- so the dashboard, the invoice list, the "Payment due" strip and the ageing reports all agree.
UPDATE "invoices" SET "due_date" = "invoice_date" WHERE "due_date" IS NULL;

-- AlterTable
ALTER TABLE "invoices" ALTER COLUMN "due_date" SET NOT NULL;
