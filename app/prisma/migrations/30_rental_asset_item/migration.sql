-- A rental asset can be made from an inventory item (owner request 2026-12-07). Optional; existing assets keep NULL.
-- AlterTable
ALTER TABLE "rental_assets" ADD COLUMN     "product_id" UUID;

-- CreateIndex
CREATE INDEX "rental_assets_product_id_idx" ON "rental_assets"("product_id");

-- AddForeignKey
ALTER TABLE "rental_assets" ADD CONSTRAINT "rental_assets_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
