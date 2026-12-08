-- Rental agreements are replaced by rental invoices (RENTAL_INVOICES_PLAN.md Step 8).
-- The live rows were Fixo test data only (4 agreements, 4 items, 1 return; checked 2026-12-08).

-- Units an agreement had marked Rented, with no rental invoice hire open on them, are free again
UPDATE "rental_assets" a SET "status" = 'AVAILABLE', "updated_at" = now()
WHERE a."status" = 'RENTED'
  AND NOT EXISTS (SELECT 1 FROM "rental_hires" h WHERE h."asset_id" = a."id" AND h."returned_at" IS NULL);

DROP TABLE "rental_returns";
DROP TABLE "rental_agreement_items";
DROP TABLE "rental_agreements";

DROP TYPE "DepositStatus";
DROP TYPE "RentalBillingCycle";
DROP TYPE "RentalStatus";
