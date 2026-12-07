-- Rentals as rental invoices, Step 1 (RENTAL_INVOICES_PLAN.md, owner 2026-12-07): invoice kind and rental period,
-- the units (serial numbers) on rental lines, units out on hire, security deposits. No grants: server only.

-- A blank serial number means none, so the per-business unique serial below ignores it
UPDATE "rental_assets" SET "serial_number" = NULL WHERE "serial_number" IS NOT NULL AND trim("serial_number") = '';

-- CreateEnum
CREATE TYPE "InvoiceKind" AS ENUM ('STANDARD', 'RENTAL', 'RENTAL_CHARGES');

-- CreateEnum
CREATE TYPE "RentalPeriod" AS ENUM ('MONTH', 'WEEK', 'CUSTOM');

-- CreateEnum
CREATE TYPE "RentalDepositStatus" AS ENUM ('HELD', 'SETTLED');

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "kind" "InvoiceKind" NOT NULL DEFAULT 'STANDARD',
ADD COLUMN     "rental_from" TIMESTAMP(3),
ADD COLUMN     "rental_period" "RentalPeriod",
ADD COLUMN     "rental_prev_invoice_id" TEXT,
ADD COLUMN     "rental_to" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "invoice_line_units" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "invoice_item_id" TEXT NOT NULL,
    "asset_id" UUID NOT NULL,
    "serial_number" TEXT,
    "asset_code" TEXT NOT NULL,

    CONSTRAINT "invoice_line_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_hires" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "out_invoice_id" TEXT NOT NULL,
    "out_date" TIMESTAMP(3) NOT NULL,
    "paid_until" TIMESTAMP(3) NOT NULL,
    "returned_at" TIMESTAMP(3),
    "return_condition" "AssetCondition",
    "return_notes" TEXT,
    "charges_invoice_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rental_hires_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_deposits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "invoice_id" TEXT,
    "amount" DECIMAL(15,2) NOT NULL,
    "currency_code" TEXT NOT NULL,
    "received_on" TIMESTAMP(3) NOT NULL,
    "payment_method" TEXT,
    "reference" TEXT,
    "refunded" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "kept" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "settled_on" TIMESTAMP(3),
    "status" "RentalDepositStatus" NOT NULL DEFAULT 'HELD',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rental_deposits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "invoice_line_units_tenant_id_idx" ON "invoice_line_units"("tenant_id");

-- CreateIndex
CREATE INDEX "invoice_line_units_asset_id_idx" ON "invoice_line_units"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_line_units_invoice_item_id_asset_id_key" ON "invoice_line_units"("invoice_item_id", "asset_id");

-- CreateIndex
CREATE INDEX "rental_hires_tenant_id_contact_id_idx" ON "rental_hires"("tenant_id", "contact_id");

-- CreateIndex
CREATE INDEX "rental_hires_asset_id_idx" ON "rental_hires"("asset_id");

-- CreateIndex
CREATE INDEX "rental_hires_out_invoice_id_idx" ON "rental_hires"("out_invoice_id");

-- CreateIndex
CREATE INDEX "rental_deposits_tenant_id_contact_id_idx" ON "rental_deposits"("tenant_id", "contact_id");

-- CreateIndex
CREATE INDEX "rental_deposits_invoice_id_idx" ON "rental_deposits"("invoice_id");

-- CreateIndex
CREATE INDEX "invoices_tenant_id_kind_idx" ON "invoices"("tenant_id", "kind");

-- CreateIndex
CREATE INDEX "invoices_rental_prev_invoice_id_idx" ON "invoices"("rental_prev_invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "rental_assets_tenant_id_serial_number_key" ON "rental_assets"("tenant_id", "serial_number");

-- AddForeignKey
ALTER TABLE "invoice_line_units" ADD CONSTRAINT "invoice_line_units_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line_units" ADD CONSTRAINT "invoice_line_units_invoice_item_id_fkey" FOREIGN KEY ("invoice_item_id") REFERENCES "invoice_line_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line_units" ADD CONSTRAINT "invoice_line_units_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "rental_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_hires" ADD CONSTRAINT "rental_hires_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_hires" ADD CONSTRAINT "rental_hires_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "rental_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_hires" ADD CONSTRAINT "rental_hires_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_hires" ADD CONSTRAINT "rental_hires_out_invoice_id_fkey" FOREIGN KEY ("out_invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_hires" ADD CONSTRAINT "rental_hires_charges_invoice_id_fkey" FOREIGN KEY ("charges_invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_deposits" ADD CONSTRAINT "rental_deposits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_deposits" ADD CONSTRAINT "rental_deposits_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_deposits" ADD CONSTRAINT "rental_deposits_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Server only (Prisma); no policies, so the Supabase API sees nothing
ALTER TABLE "invoice_line_units" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rental_hires" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rental_deposits" ENABLE ROW LEVEL SECURITY;
