-- Recurring bills and expenses (Phase 6 Step 3): schedules and the drafts made on each run day. Server-only tables (RLS on, no grants).
-- CreateTable
CREATE TABLE "recurring_purchases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "frequency" "RecurringFrequency" NOT NULL DEFAULT 'MONTHLY',
    "next_run_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "contact_id" UUID,
    "currency_code" TEXT NOT NULL,
    "lines" JSONB NOT NULL DEFAULT '[]',
    "due_days" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT,
    "category" TEXT,
    "account_id" UUID,
    "payment_account_id" UUID,
    "amount" DECIMAL(15,2),
    "tax_amount" DECIMAL(15,2),
    "notes" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recurring_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_purchase_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "schedule_id" UUID NOT NULL,
    "run_date" TIMESTAMP(3) NOT NULL,
    "doc_kind" TEXT NOT NULL,
    "doc_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurring_purchase_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recurring_purchases_tenant_id_status_next_run_date_idx" ON "recurring_purchases"("tenant_id", "status", "next_run_date");

-- CreateIndex
CREATE INDEX "recurring_purchase_runs_tenant_id_idx" ON "recurring_purchase_runs"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "recurring_purchase_runs_schedule_id_run_date_key" ON "recurring_purchase_runs"("schedule_id", "run_date");

-- AddForeignKey
ALTER TABLE "recurring_purchases" ADD CONSTRAINT "recurring_purchases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_purchase_runs" ADD CONSTRAINT "recurring_purchase_runs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_purchase_runs" ADD CONSTRAINT "recurring_purchase_runs_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "recurring_purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "recurring_purchases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurring_purchase_runs" ENABLE ROW LEVEL SECURITY;
