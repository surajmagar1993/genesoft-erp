-- Salary revisions (Phase 5 Step 3): each employee's salary history; payroll pays a month at the revision in force on its last day. Server-only table (RLS on, no grants).
-- CreateTable
CREATE TABLE "salary_revisions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "effective_date" TIMESTAMP(3) NOT NULL,
    "monthly_salary" DECIMAL(15,2) NOT NULL,
    "previous_salary" DECIMAL(15,2),
    "reason" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "salary_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "salary_revisions_tenant_id_employee_id_idx" ON "salary_revisions"("tenant_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_revisions_employee_id_effective_date_key" ON "salary_revisions"("employee_id", "effective_date");

-- AddForeignKey
ALTER TABLE "salary_revisions" ADD CONSTRAINT "salary_revisions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_revisions" ADD CONSTRAINT "salary_revisions_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "salary_revisions" ENABLE ROW LEVEL SECURITY;

-- Today's salaries become each employee's first entry, from their joining day
INSERT INTO "salary_revisions" ("tenant_id", "employee_id", "effective_date", "monthly_salary", "reason")
SELECT "tenant_id", "id", date_trunc('day', "joining_date"), "basic_salary", 'Salary when the history began'
FROM "employees"
WHERE "basic_salary" > 0;
