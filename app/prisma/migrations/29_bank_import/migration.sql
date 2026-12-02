-- AlterTable
ALTER TABLE "bank_accounts" ADD COLUMN     "csv_mapping" JSONB;

-- AlterTable
ALTER TABLE "bank_transactions" ADD COLUMN     "import_key" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "bank_transactions_bank_account_id_import_key_key" ON "bank_transactions"("bank_account_id", "import_key");

