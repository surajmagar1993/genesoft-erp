-- Phase 2 Step 2: days added to or taken off an employee's leave balance by hand (opening balances, grants, corrections; comp-off from Step 3).

-- CreateEnum
CREATE TYPE "LeaveAdjustmentKind" AS ENUM ('OPENING', 'GRANT', 'CORRECTION', 'COMP_OFF');

-- CreateTable
CREATE TABLE "leave_adjustments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "leave_type_id" UUID NOT NULL,
    "leave_year" INTEGER NOT NULL,
    "days" DECIMAL(5,1) NOT NULL,
    "kind" "LeaveAdjustmentKind" NOT NULL DEFAULT 'GRANT',
    "reason" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "leave_adjustments_tenant_id_employee_id_leave_year_idx" ON "leave_adjustments"("tenant_id", "employee_id", "leave_year");

-- CreateIndex
CREATE INDEX "leave_adjustments_leave_type_id_idx" ON "leave_adjustments"("leave_type_id");

-- AddForeignKey
ALTER TABLE "leave_adjustments" ADD CONSTRAINT "leave_adjustments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_adjustments" ADD CONSTRAINT "leave_adjustments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_adjustments" ADD CONSTRAINT "leave_adjustments_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- No direct table access from the browser (see 6_no_direct_table_access)
ALTER TABLE "leave_adjustments" ENABLE ROW LEVEL SECURITY;
