-- Employee exits (Phase 5 Step 5): resignation or termination, notice and last working day, offboarding checklist, exit interview (HR only). Server-only table (RLS on, no grants).
-- CreateTable
CREATE TABLE "employee_exits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "notice_date" TIMESTAMP(3) NOT NULL,
    "last_working_day" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "checklist_id" UUID,
    "interview" JSONB,
    "interviewed_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_exits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_exits_tenant_id_status_idx" ON "employee_exits"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "employee_exits_employee_id_idx" ON "employee_exits"("employee_id");

-- AddForeignKey
ALTER TABLE "employee_exits" ADD CONSTRAINT "employee_exits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_exits" ADD CONSTRAINT "employee_exits_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "employee_exits" ENABLE ROW LEVEL SECURITY;
