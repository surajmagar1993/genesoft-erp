-- Discount on each line (Phase 3 Step 4): the line's own discount as entered, a % or an amount. Defaults (0, PERCENT) change no saved total; invoice_line_items.discount existed unused (0 on every row when added).
-- Also widens tax rates on quote/order lines and the invoice VAT rate to 3 decimals: 8.875% was stored as 8.88%, so an order made from a quote taxed at the wrong rate. Existing values are kept exactly.
-- AlterTable
ALTER TABLE "invoice_line_items" ADD COLUMN     "discount_type" "DiscountType" NOT NULL DEFAULT 'PERCENT',
ALTER COLUMN "vat_rate" SET DATA TYPE DECIMAL(6,3);

-- AlterTable
ALTER TABLE "quote_items" ADD COLUMN     "discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "discount_type" "DiscountType" NOT NULL DEFAULT 'PERCENT',
ALTER COLUMN "tax_percent" SET DATA TYPE DECIMAL(6,3);

-- AlterTable
ALTER TABLE "sales_order_items" ADD COLUMN     "discount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "discount_type" "DiscountType" NOT NULL DEFAULT 'PERCENT',
ALTER COLUMN "tax_percent" SET DATA TYPE DECIMAL(6,3);

