-- Serial items Step 4: invoice lines name the serials they sell; a sold serial remembers the invoice
ALTER TABLE "invoice_line_items" ADD COLUMN "serial_numbers" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "product_serials" ADD COLUMN "sold_ref" TEXT;
CREATE INDEX "product_serials_tenant_sold_ref_idx" ON "product_serials"("tenant_id", "sold_ref");
