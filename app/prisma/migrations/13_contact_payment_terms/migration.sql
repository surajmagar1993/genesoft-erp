-- Customer default payment terms (Phase 3 Step 2). Nullable: existing customers keep the business default.
ALTER TABLE "contacts" ADD COLUMN "payment_terms" TEXT;
