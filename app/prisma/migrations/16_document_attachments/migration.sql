-- Attachments on invoices, quotes, sales orders and bills (Phase 3 Step 5). Files live in the private site-private bucket under tenant-docs/<tenantId>/; server-only table (RLS on, no grants).
-- CreateTable
CREATE TABLE "document_attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "doc_kind" TEXT NOT NULL,
    "doc_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "send_with_email" BOOLEAN NOT NULL DEFAULT true,
    "uploaded_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_attachments_tenant_id_doc_kind_doc_id_idx" ON "document_attachments"("tenant_id", "doc_kind", "doc_id");

-- AddForeignKey
ALTER TABLE "document_attachments" ADD CONSTRAINT "document_attachments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "document_attachments" ENABLE ROW LEVEL SECURITY;
