-- Employee files (Phase 5 Step 1): ID proofs, certificates, signed letters. Files live in the private site-private bucket under tenant-hr/<tenantId>/<employeeId>/; server-only table (RLS on, no grants).
-- CreateTable
CREATE TABLE "employee_files" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "hr_only" BOOLEAN NOT NULL DEFAULT false,
    "uploaded_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_files_tenant_id_employee_id_idx" ON "employee_files"("tenant_id", "employee_id");

-- AddForeignKey
ALTER TABLE "employee_files" ADD CONSTRAINT "employee_files_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_files" ADD CONSTRAINT "employee_files_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "employee_files" ENABLE ROW LEVEL SECURITY;
