-- Salesperson on invoices, quotes and sales orders (Phase 3 Step 3): a team member (profiles.id), cleared if they are removed. Nullable: existing documents have none.
-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "salesperson_id" UUID;

-- AlterTable
ALTER TABLE "quotes" ADD COLUMN     "salesperson_id" UUID;

-- AlterTable
ALTER TABLE "sales_orders" ADD COLUMN     "salesperson_id" UUID;

-- CreateIndex
CREATE INDEX "invoices_tenant_id_salesperson_id_idx" ON "invoices"("tenant_id", "salesperson_id");

-- CreateIndex
CREATE INDEX "quotes_tenant_id_salesperson_id_idx" ON "quotes"("tenant_id", "salesperson_id");

-- CreateIndex
CREATE INDEX "sales_orders_tenant_id_salesperson_id_idx" ON "sales_orders"("tenant_id", "salesperson_id");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_salesperson_id_fkey" FOREIGN KEY ("salesperson_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_salesperson_id_fkey" FOREIGN KEY ("salesperson_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_salesperson_id_fkey" FOREIGN KEY ("salesperson_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

