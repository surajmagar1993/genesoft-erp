-- Serial items (SERIAL_ITEMS_PLAN.md Step 0): one item per model, its units in product_serials;
-- a serial number belongs to one item in the business (the table was empty when this ran)

-- DropIndex (a constraint on the live database, a plain index where the baseline made one)
ALTER TABLE "product_serials" DROP CONSTRAINT IF EXISTS "product_serials_tenant_product_serial_key";
DROP INDEX IF EXISTS "product_serials_tenant_product_serial_key";

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "tracks_serials" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "product_serials_tenant_serial_key" ON "product_serials"("tenant_id", "serial_number");
