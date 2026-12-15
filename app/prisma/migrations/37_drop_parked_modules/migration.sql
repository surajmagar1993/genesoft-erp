-- Permanently delete the switched-off modules (owner decision 2026-12-16): CRM Emails, Web Forms,
-- Purchase RFQ, Finance Budgets and the Report builder. WhatsApp kept no tables of its own.
-- Only these modules' own tables and enums; no column of a live table changes.
-- DropForeignKey
ALTER TABLE IF EXISTS "budget_items" DROP CONSTRAINT IF EXISTS "budget_items_account_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "budget_items" DROP CONSTRAINT IF EXISTS "budget_items_budget_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "budget_items" DROP CONSTRAINT IF EXISTS "budget_items_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "budgets" DROP CONSTRAINT IF EXISTS "budgets_department_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "budgets" DROP CONSTRAINT IF EXISTS "budgets_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "custom_reports" DROP CONSTRAINT IF EXISTS "custom_reports_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "email_accounts" DROP CONSTRAINT IF EXISTS "email_accounts_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_contact_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_deal_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_email_account_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_lead_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "email_templates" DROP CONSTRAINT IF EXISTS "email_templates_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "form_submissions" DROP CONSTRAINT IF EXISTS "form_submissions_contact_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "form_submissions" DROP CONSTRAINT IF EXISTS "form_submissions_lead_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "form_submissions" DROP CONSTRAINT IF EXISTS "form_submissions_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "form_submissions" DROP CONSTRAINT IF EXISTS "form_submissions_web_form_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "request_for_quotations" DROP CONSTRAINT IF EXISTS "request_for_quotations_converted_po_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "request_for_quotations" DROP CONSTRAINT IF EXISTS "request_for_quotations_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "rfq_items" DROP CONSTRAINT IF EXISTS "rfq_items_product_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "rfq_items" DROP CONSTRAINT IF EXISTS "rfq_items_rfq_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "rfq_vendor_quote_items" DROP CONSTRAINT IF EXISTS "rfq_vendor_quote_items_quote_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "rfq_vendor_quote_items" DROP CONSTRAINT IF EXISTS "rfq_vendor_quote_items_rfq_item_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "rfq_vendor_quotes" DROP CONSTRAINT IF EXISTS "rfq_vendor_quotes_rfq_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "rfq_vendor_quotes" DROP CONSTRAINT IF EXISTS "rfq_vendor_quotes_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "rfq_vendor_quotes" DROP CONSTRAINT IF EXISTS "rfq_vendor_quotes_vendor_id_fkey";

-- DropForeignKey
ALTER TABLE IF EXISTS "web_forms" DROP CONSTRAINT IF EXISTS "web_forms_tenant_id_fkey";

-- DropTable
DROP TABLE IF EXISTS "budget_items" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "budgets" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "custom_reports" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "email_accounts" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "email_messages" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "email_templates" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "form_submissions" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "request_for_quotations" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "rfq_items" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "rfq_vendor_quote_items" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "rfq_vendor_quotes" CASCADE;

-- DropTable
DROP TABLE IF EXISTS "web_forms" CASCADE;

-- DropEnum
DROP TYPE IF EXISTS "EmailDirection";

-- DropEnum
DROP TYPE IF EXISTS "EmailProvider";

-- DropEnum
DROP TYPE IF EXISTS "EmailStatus";

-- DropEnum
DROP TYPE IF EXISTS "EmailTemplateCategory";

-- DropEnum
DROP TYPE IF EXISTS "FormSubmissionStatus";

-- DropEnum
DROP TYPE IF EXISTS "WebFormStatus";

-- DropEnum
DROP TYPE IF EXISTS "WebFormType";

-- DropEnum
DROP TYPE IF EXISTS "budget_period_type";

-- DropEnum
DROP TYPE IF EXISTS "budget_status";

-- DropEnum
DROP TYPE IF EXISTS "rfq_status";

-- DropEnum
DROP TYPE IF EXISTS "rfq_vendor_status";
