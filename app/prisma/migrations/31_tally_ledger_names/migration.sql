-- Tally ledger names as first issued, so later exports keep them after a rename (2026-12-07). No grants: server only.
-- CreateTable
CREATE TABLE "tally_ledger_names" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tally_ledger_names_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tally_ledger_names_tenant_id_source_id_key" ON "tally_ledger_names"("tenant_id", "source_id");

-- AddForeignKey
ALTER TABLE "tally_ledger_names" ADD CONSTRAINT "tally_ledger_names_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Server only (Prisma); no policies, so the Supabase API sees nothing
ALTER TABLE "tally_ledger_names" ENABLE ROW LEVEL SECURITY;
