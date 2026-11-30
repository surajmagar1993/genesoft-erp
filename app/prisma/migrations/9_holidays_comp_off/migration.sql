-- Phase 2 Step 3: holidays (HR Settings → Holidays) and comp-off requests (credit for a weekend or holiday worked).

-- CreateTable
CREATE TABLE "holidays" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "is_optional" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comp_off_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "worked_on" DATE NOT NULL,
    "days" DECIMAL(2,1) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "adjustment_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comp_off_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "holidays_tenant_id_date_key" ON "holidays"("tenant_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "comp_off_requests_adjustment_id_key" ON "comp_off_requests"("adjustment_id");

-- CreateIndex
CREATE INDEX "comp_off_requests_tenant_id_status_idx" ON "comp_off_requests"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "comp_off_requests_tenant_id_employee_id_worked_on_key" ON "comp_off_requests"("tenant_id", "employee_id", "worked_on");

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comp_off_requests" ADD CONSTRAINT "comp_off_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comp_off_requests" ADD CONSTRAINT "comp_off_requests_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comp_off_requests" ADD CONSTRAINT "comp_off_requests_adjustment_id_fkey" FOREIGN KEY ("adjustment_id") REFERENCES "leave_adjustments"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- No direct table access from the browser (see 6_no_direct_table_access)
ALTER TABLE "holidays" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "comp_off_requests" ENABLE ROW LEVEL SECURITY;
