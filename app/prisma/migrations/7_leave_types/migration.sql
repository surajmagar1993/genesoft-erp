-- Phase 2 Step 1: each business defines its own leave types (Settings → HR → Leave types).
-- The old fixed list (leaves.type) stays, read-only, until a later clean-up.

-- CreateEnum
CREATE TYPE "LeaveAccrual" AS ENUM ('YEARLY', 'MONTHLY');

-- AlterTable
ALTER TABLE "leaves" ADD COLUMN     "leave_type_id" UUID;

-- CreateTable
CREATE TABLE "leave_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "color" TEXT,
    "is_paid" BOOLEAN NOT NULL DEFAULT true,
    "yearly_days" DECIMAL(5,1) NOT NULL DEFAULT 0,
    "accrual" "LeaveAccrual" NOT NULL DEFAULT 'YEARLY',
    "carry_forward_days" DECIMAL(5,1) NOT NULL DEFAULT 0,
    "allow_half_day" BOOLEAN NOT NULL DEFAULT true,
    "document_after_days" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "legacy_type" "LeaveType",
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "leave_types_tenant_id_code_key" ON "leave_types"("tenant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "leave_types_tenant_id_name_key" ON "leave_types"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "leaves_leave_type_id_idx" ON "leaves"("leave_type_id");

-- AddForeignKey
ALTER TABLE "leaves" ADD CONSTRAINT "leaves_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_types" ADD CONSTRAINT "leave_types_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- No direct table access from the browser (see 6_no_direct_table_access)
ALTER TABLE "leave_types" ENABLE ROW LEVEL SECURITY;

-- Existing leaves keep their meaning: each business gets a type for every old type it has used
-- (no yearly allowance is guessed: the business sets it), and its leaves point to that type.
INSERT INTO "leave_types" ("tenant_id", "name", "code", "is_paid", "legacy_type", "sort_order", "updated_at")
SELECT DISTINCT l."tenant_id",
  CASE l."type" WHEN 'CASUAL' THEN 'Casual leave' WHEN 'SICK' THEN 'Sick leave' WHEN 'ANNUAL' THEN 'Annual leave'
                WHEN 'MATERNITY' THEN 'Maternity leave' WHEN 'PATERNITY' THEN 'Paternity leave' ELSE 'Unpaid leave' END,
  CASE l."type" WHEN 'CASUAL' THEN 'CL' WHEN 'SICK' THEN 'SL' WHEN 'ANNUAL' THEN 'AL'
                WHEN 'MATERNITY' THEN 'ML' WHEN 'PATERNITY' THEN 'PL' ELSE 'LOP' END,
  l."type" <> 'UNPAID',
  l."type",
  CASE l."type" WHEN 'CASUAL' THEN 1 WHEN 'SICK' THEN 2 WHEN 'ANNUAL' THEN 3 WHEN 'MATERNITY' THEN 4 WHEN 'PATERNITY' THEN 5 ELSE 6 END,
  CURRENT_TIMESTAMP
FROM "leaves" l
WHERE l."leave_type_id" IS NULL
ON CONFLICT DO NOTHING;

UPDATE "leaves" l SET "leave_type_id" = t."id"
FROM "leave_types" t
WHERE t."tenant_id" = l."tenant_id" AND t."legacy_type" = l."type" AND l."leave_type_id" IS NULL;
