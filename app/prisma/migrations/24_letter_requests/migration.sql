-- Letter requests (Phase 5 Step 6): an employee asks HR for a letter; HR issues it or declines with a reason. Server-only table (RLS on, no grants).
-- CreateTable
CREATE TABLE "letter_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "letter_id" UUID,
    "decline_reason" TEXT,
    "requested_by" UUID,
    "decided_by" UUID,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "letter_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "letter_requests_tenant_id_status_idx" ON "letter_requests"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "letter_requests_employee_id_idx" ON "letter_requests"("employee_id");

-- AddForeignKey
ALTER TABLE "letter_requests" ADD CONSTRAINT "letter_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "letter_requests" ADD CONSTRAINT "letter_requests_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "letter_requests" ADD CONSTRAINT "letter_requests_letter_id_fkey" FOREIGN KEY ("letter_id") REFERENCES "employee_letters"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "letter_requests" ENABLE ROW LEVEL SECURITY;
