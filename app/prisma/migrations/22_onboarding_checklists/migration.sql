-- Onboarding and offboarding checklists (Phase 5 Step 4), and offer letters issued to candidates (a letter belongs to an employee or a candidate). Server-only tables (RLS on, no grants).
-- AlterTable
ALTER TABLE "employee_letters" ADD COLUMN     "applicant_id" UUID,
ALTER COLUMN "employee_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "checklist_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "items" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklist_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_checklists" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),
    "created_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_checklist_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "checklist_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "due_date" TIMESTAMP(3),
    "sort" INTEGER NOT NULL DEFAULT 0,
    "done_at" TIMESTAMP(3),
    "done_by" UUID,
    "waived_reason" TEXT,

    CONSTRAINT "employee_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "checklist_templates_tenant_id_kind_idx" ON "checklist_templates"("tenant_id", "kind");

-- CreateIndex
CREATE INDEX "employee_checklists_tenant_id_employee_id_idx" ON "employee_checklists"("tenant_id", "employee_id");

-- CreateIndex
CREATE INDEX "employee_checklists_tenant_id_kind_completed_at_idx" ON "employee_checklists"("tenant_id", "kind", "completed_at");

-- CreateIndex
CREATE INDEX "employee_checklist_items_checklist_id_idx" ON "employee_checklist_items"("checklist_id");

-- CreateIndex
CREATE INDEX "employee_letters_applicant_id_idx" ON "employee_letters"("applicant_id");

-- AddForeignKey
ALTER TABLE "employee_letters" ADD CONSTRAINT "employee_letters_applicant_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "job_applicants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_templates" ADD CONSTRAINT "checklist_templates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_checklists" ADD CONSTRAINT "employee_checklists_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_checklists" ADD CONSTRAINT "employee_checklists_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_checklist_items" ADD CONSTRAINT "employee_checklist_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_checklist_items" ADD CONSTRAINT "employee_checklist_items_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "employee_checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Every letter belongs to an employee or a candidate
ALTER TABLE "employee_letters" ADD CONSTRAINT "employee_letters_owner_check" CHECK ("employee_id" IS NOT NULL OR "applicant_id" IS NOT NULL);

ALTER TABLE "checklist_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_checklists" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_checklist_items" ENABLE ROW LEVEL SECURITY;
