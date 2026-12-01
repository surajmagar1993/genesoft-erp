-- Vendor credits (Phase 6 Step 2): credits from suppliers, their lines and refunds received. Server-only tables (RLS on, no grants).
-- CreateTable
CREATE TABLE "vendor_credits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "credit_number" TEXT NOT NULL,
    "vendor_reference" TEXT,
    "contact_id" UUID NOT NULL,
    "bill_id" UUID,
    "credit_date" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "subtotal" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "used_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "refunded_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "currency_code" TEXT NOT NULL,
    "exchange_rate" DECIMAL(20,10),
    "notes" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_credits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_credit_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "vendor_credit_id" UUID NOT NULL,
    "product_id" UUID,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(15,2) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(15,2) NOT NULL,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "vendor_credit_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_credit_refunds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "vendor_credit_id" UUID NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "refund_date" TIMESTAMP(3) NOT NULL,
    "payment_method" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
    "reference" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_credit_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vendor_credits_tenant_id_status_idx" ON "vendor_credits"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "vendor_credits_contact_id_idx" ON "vendor_credits"("contact_id");

-- CreateIndex
CREATE INDEX "vendor_credits_bill_id_idx" ON "vendor_credits"("bill_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_credits_tenant_id_credit_number_key" ON "vendor_credits"("tenant_id", "credit_number");

-- CreateIndex
CREATE INDEX "vendor_credit_items_vendor_credit_id_idx" ON "vendor_credit_items"("vendor_credit_id");

-- CreateIndex
CREATE INDEX "vendor_credit_items_product_id_idx" ON "vendor_credit_items"("product_id");

-- CreateIndex
CREATE INDEX "vendor_credit_refunds_vendor_credit_id_idx" ON "vendor_credit_refunds"("vendor_credit_id");

-- AddForeignKey
ALTER TABLE "vendor_credits" ADD CONSTRAINT "vendor_credits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_credits" ADD CONSTRAINT "vendor_credits_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_credits" ADD CONSTRAINT "vendor_credits_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_credit_items" ADD CONSTRAINT "vendor_credit_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_credit_items" ADD CONSTRAINT "vendor_credit_items_vendor_credit_id_fkey" FOREIGN KEY ("vendor_credit_id") REFERENCES "vendor_credits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_credit_items" ADD CONSTRAINT "vendor_credit_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_credit_refunds" ADD CONSTRAINT "vendor_credit_refunds_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_credit_refunds" ADD CONSTRAINT "vendor_credit_refunds_vendor_credit_id_fkey" FOREIGN KEY ("vendor_credit_id") REFERENCES "vendor_credits"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "vendor_credits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vendor_credit_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vendor_credit_refunds" ENABLE ROW LEVEL SECURITY;
