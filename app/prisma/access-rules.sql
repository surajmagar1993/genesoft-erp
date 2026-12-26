-- Access rules of the live Supabase database, copied from it (read-only) on 2026-12-27.
-- For rebuilding a database from scratch: run after `prisma migrate deploy` on a new, empty Supabase project.
-- Not a migration: the live database already has all of this, so never run it there. Policies that a
-- migration already created will report "already exists"; skip those.

-- 1. Row level security switched on (125 tables)
ALTER TABLE public."_prisma_migrations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."admin_audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."applicant_interviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."appraisal_cycles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."approval_actions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."approval_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."approval_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."attendance_corrections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."attendances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."bank_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."bank_statements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."bank_transactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."bill_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."bill_of_materials" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."bill_of_materials_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."bills" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."checklist_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."communication_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."comp_off_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."companies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."credit_note_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."credit_note_refunds" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."credit_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."deals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."delivery_challan_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."delivery_challans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."designations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."document_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."document_counters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_checklist_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_checklists" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_exits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employee_letters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."employees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."exchange_rate_cache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."expenses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."geo_cities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."geo_postal_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."geo_states" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."global_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."holidays" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."invoice_line_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."invoice_line_units" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."job_applicants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."job_openings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."journal_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."journal_entry_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."leads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."leave_adjustments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."leave_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."leaves" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ledger_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."letter_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."letter_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."payroll_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."payslips" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."performance_reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."portal_ticket_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."portal_tickets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."price_list_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."price_lists" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."pricing_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."product_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."product_serials" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."products" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."project_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."project_milestones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."project_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."project_time_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."projects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."purchase_order_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."purchase_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."quality_inspections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."quote_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."quotes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."recurring_executions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."recurring_profile_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."recurring_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."recurring_purchase_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."recurring_purchases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."rental_assets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."rental_deposits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."rental_hires" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salary_revisions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salary_structures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."sales_order_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."sales_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."shift_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."shifts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."site_content" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."site_content_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."site_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."site_leads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."site_media" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."site_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."stock_movements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."support_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."support_tickets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."system_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."tally_ledger_names" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."tax_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."tax_rates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."tenant_audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."timesheets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."training_enrollments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."training_programs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."vendor_credit_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."vendor_credit_refunds" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."vendor_credits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."warehouse_stocks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."warehouses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."work_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."workflow_executions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."workflow_rules" ENABLE ROW LEVEL SECURITY;

-- 2. Functions in public (1)
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;
CREATE EVENT TRIGGER "ensure_rls" ON ddl_command_end WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') EXECUTE FUNCTION public."rls_auto_enable"();

-- 3. Triggers (0)

-- 4. Policies (178)
CREATE POLICY "no_public_api_access" ON "public"."_prisma_migrations" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "Tenant delete accounts" ON "public"."accounts" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert accounts" ON "public"."accounts" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select accounts" ON "public"."accounts" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update accounts" ON "public"."accounts" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."admin_audit_logs" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "tenant_applicant_interviews" ON "public"."applicant_interviews" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."appraisal_cycles" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "tenant_isolation_attendances" ON "public"."attendances" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_bank_accounts" ON "public"."bank_accounts" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_bank_statements" ON "public"."bank_statements" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_bank_transactions" ON "public"."bank_transactions" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete bill_items" ON "public"."bill_items" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((bill_id IN ( SELECT bills.id
   FROM bills
  WHERE (bills.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant insert bill_items" ON "public"."bill_items" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((bill_id IN ( SELECT bills.id
   FROM bills
  WHERE (bills.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant select bill_items" ON "public"."bill_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((bill_id IN ( SELECT bills.id
   FROM bills
  WHERE (bills.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant update bill_items" ON "public"."bill_items" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((bill_id IN ( SELECT bills.id
   FROM bills
  WHERE (bills.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "tenant_bom" ON "public"."bill_of_materials" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_bom_items" ON "public"."bill_of_materials_items" AS PERMISSIVE FOR ALL TO "authenticated" USING ((bom_id IN ( SELECT bill_of_materials.id
   FROM bill_of_materials
  WHERE (bill_of_materials.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid))))))) WITH CHECK ((bom_id IN ( SELECT bill_of_materials.id
   FROM bill_of_materials
  WHERE (bill_of_materials.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant delete bills" ON "public"."bills" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert bills" ON "public"."bills" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select bills" ON "public"."bills" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update bills" ON "public"."bills" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete comms" ON "public"."communication_logs" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert comms" ON "public"."communication_logs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select comms" ON "public"."communication_logs" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update comms" ON "public"."communication_logs" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."companies" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "Users can delete tenant contacts" ON "public"."contacts" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can insert tenant contacts" ON "public"."contacts" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can update tenant contacts" ON "public"."contacts" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can view tenant contacts" ON "public"."contacts" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_credit_note_items" ON "public"."credit_note_items" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_credit_note_refunds" ON "public"."credit_note_refunds" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_credit_notes" ON "public"."credit_notes" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete deals" ON "public"."deals" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert deals" ON "public"."deals" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select deals" ON "public"."deals" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update deals" ON "public"."deals" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_delivery_challan_items" ON "public"."delivery_challan_items" AS PERMISSIVE FOR ALL TO "authenticated" USING ((challan_id IN ( SELECT delivery_challans.id
   FROM delivery_challans
  WHERE (delivery_challans.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid))))))) WITH CHECK ((challan_id IN ( SELECT delivery_challans.id
   FROM delivery_challans
  WHERE (delivery_challans.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "tenant_challans" ON "public"."delivery_challans" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_isolation_departments" ON "public"."departments" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_isolation_designations" ON "public"."designations" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."document_counters" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."employee_goals" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "tenant_isolation_employees" ON "public"."employees" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."exchange_rate_cache" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "tenant_expenses" ON "public"."expenses" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."geo_cities" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."geo_postal_codes" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."geo_states" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."global_settings" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "Tenant delete inv_items" ON "public"."invoice_line_items" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((invoice_id IN ( SELECT invoices.id
   FROM invoices
  WHERE (invoices.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant insert inv_items" ON "public"."invoice_line_items" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((invoice_id IN ( SELECT invoices.id
   FROM invoices
  WHERE (invoices.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant select inv_items" ON "public"."invoice_line_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((invoice_id IN ( SELECT invoices.id
   FROM invoices
  WHERE (invoices.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant update inv_items" ON "public"."invoice_line_items" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((invoice_id IN ( SELECT invoices.id
   FROM invoices
  WHERE (invoices.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant delete invoices" ON "public"."invoices" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert invoices" ON "public"."invoices" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select invoices" ON "public"."invoices" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update invoices" ON "public"."invoices" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_job_applicants" ON "public"."job_applicants" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_job_openings" ON "public"."job_openings" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_journal_entries" ON "public"."journal_entries" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_journal_entry_lines" ON "public"."journal_entry_lines" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete leads" ON "public"."leads" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert leads" ON "public"."leads" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select leads" ON "public"."leads" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update leads" ON "public"."leads" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_isolation_leaves" ON "public"."leaves" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete ledger" ON "public"."ledger_entries" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert ledger" ON "public"."ledger_entries" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select ledger" ON "public"."ledger_entries" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update ledger" ON "public"."ledger_entries" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete notifications" ON "public"."notifications" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert notifications" ON "public"."notifications" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select notifications" ON "public"."notifications" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update notifications" ON "public"."notifications" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete payments" ON "public"."payments" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert payments" ON "public"."payments" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select payments" ON "public"."payments" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update payments" ON "public"."payments" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_payroll_runs" ON "public"."payroll_runs" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_payslips" ON "public"."payslips" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."performance_reviews" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "tenant_portal_ticket_messages" ON "public"."portal_ticket_messages" AS PERMISSIVE FOR ALL TO "authenticated" USING ((ticket_id IN ( SELECT portal_tickets.id
   FROM portal_tickets
  WHERE (portal_tickets.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid))))))) WITH CHECK ((ticket_id IN ( SELECT portal_tickets.id
   FROM portal_tickets
  WHERE (portal_tickets.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "tenant_portal_tickets" ON "public"."portal_tickets" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_price_list_items" ON "public"."price_list_items" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_price_lists" ON "public"."price_lists" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."pricing_plans" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "tenant_product_batches" ON "public"."product_batches" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_product_serials" ON "public"."product_serials" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete products" ON "public"."products" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert products" ON "public"."products" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select products" ON "public"."products" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update products" ON "public"."products" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can view own profile" ON "public"."profiles" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "Tenant isolation" ON "public"."project_members" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant isolation" ON "public"."project_milestones" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant isolation" ON "public"."project_tasks" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant isolation" ON "public"."project_time_entries" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant isolation" ON "public"."projects" AS PERMISSIVE FOR ALL TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can delete tenant purchase order items" ON "public"."purchase_order_items" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((purchase_order_id IN ( SELECT purchase_orders.id
   FROM purchase_orders
  WHERE (purchase_orders.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Users can insert tenant purchase order items" ON "public"."purchase_order_items" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((purchase_order_id IN ( SELECT purchase_orders.id
   FROM purchase_orders
  WHERE (purchase_orders.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Users can update tenant purchase order items" ON "public"."purchase_order_items" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((purchase_order_id IN ( SELECT purchase_orders.id
   FROM purchase_orders
  WHERE (purchase_orders.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Users can view tenant purchase order items" ON "public"."purchase_order_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((purchase_order_id IN ( SELECT purchase_orders.id
   FROM purchase_orders
  WHERE (purchase_orders.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Users can delete tenant purchase orders" ON "public"."purchase_orders" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can insert tenant purchase orders" ON "public"."purchase_orders" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can update tenant purchase orders" ON "public"."purchase_orders" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can view tenant purchase orders" ON "public"."purchase_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_quality_inspections" ON "public"."quality_inspections" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete quote_items" ON "public"."quote_items" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((quote_id IN ( SELECT quotes.id
   FROM quotes
  WHERE (quotes.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant insert quote_items" ON "public"."quote_items" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((quote_id IN ( SELECT quotes.id
   FROM quotes
  WHERE (quotes.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant select quote_items" ON "public"."quote_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((quote_id IN ( SELECT quotes.id
   FROM quotes
  WHERE (quotes.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant update quote_items" ON "public"."quote_items" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((quote_id IN ( SELECT quotes.id
   FROM quotes
  WHERE (quotes.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant delete quotes" ON "public"."quotes" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert quotes" ON "public"."quotes" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select quotes" ON "public"."quotes" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update quotes" ON "public"."quotes" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_recurring_executions" ON "public"."recurring_executions" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_recurring_profile_items" ON "public"."recurring_profile_items" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_recurring_profiles" ON "public"."recurring_profiles" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_rental_assets" ON "public"."rental_assets" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_salary_structures" ON "public"."salary_structures" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete order_items" ON "public"."sales_order_items" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((order_id IN ( SELECT sales_orders.id
   FROM sales_orders
  WHERE (sales_orders.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant insert order_items" ON "public"."sales_order_items" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((order_id IN ( SELECT sales_orders.id
   FROM sales_orders
  WHERE (sales_orders.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant select order_items" ON "public"."sales_order_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((order_id IN ( SELECT sales_orders.id
   FROM sales_orders
  WHERE (sales_orders.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant update order_items" ON "public"."sales_order_items" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((order_id IN ( SELECT sales_orders.id
   FROM sales_orders
  WHERE (sales_orders.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant delete orders" ON "public"."sales_orders" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert orders" ON "public"."sales_orders" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select orders" ON "public"."sales_orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update orders" ON "public"."sales_orders" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."site_content" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."site_content_versions" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."site_items" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."site_leads" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."site_media" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."site_settings" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "Users can delete tenant stock movements" ON "public"."stock_movements" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can insert tenant stock movements" ON "public"."stock_movements" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can update tenant stock movements" ON "public"."stock_movements" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can view tenant stock movements" ON "public"."stock_movements" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete messages" ON "public"."support_messages" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((ticket_id IN ( SELECT support_tickets.id
   FROM support_tickets
  WHERE (support_tickets.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant insert messages" ON "public"."support_messages" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((ticket_id IN ( SELECT support_tickets.id
   FROM support_tickets
  WHERE (support_tickets.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant select messages" ON "public"."support_messages" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((ticket_id IN ( SELECT support_tickets.id
   FROM support_tickets
  WHERE (support_tickets.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant delete tickets" ON "public"."support_tickets" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert tickets" ON "public"."support_tickets" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select tickets" ON "public"."support_tickets" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update tickets" ON "public"."support_tickets" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert syslogs" ON "public"."system_logs" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select syslogs" ON "public"."system_logs" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete tasks" ON "public"."tasks" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert tasks" ON "public"."tasks" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select tasks" ON "public"."tasks" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update tasks" ON "public"."tasks" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete taxgroups" ON "public"."tax_groups" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant insert taxgroups" ON "public"."tax_groups" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant select taxgroups" ON "public"."tax_groups" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant update taxgroups" ON "public"."tax_groups" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Tenant delete taxrates" ON "public"."tax_rates" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tax_group_id IN ( SELECT tax_groups.id
   FROM tax_groups
  WHERE (tax_groups.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant insert taxrates" ON "public"."tax_rates" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tax_group_id IN ( SELECT tax_groups.id
   FROM tax_groups
  WHERE (tax_groups.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant select taxrates" ON "public"."tax_rates" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tax_group_id IN ( SELECT tax_groups.id
   FROM tax_groups
  WHERE (tax_groups.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "Tenant update taxrates" ON "public"."tax_rates" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tax_group_id IN ( SELECT tax_groups.id
   FROM tax_groups
  WHERE (tax_groups.tenant_id = ( SELECT profiles.tenant_id
           FROM profiles
          WHERE (profiles.id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "no_public_api_access" ON "public"."tenant_audit_logs" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "Users can view their tenant" ON "public"."tenants" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."training_enrollments" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."training_programs" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "Users can delete tenant warehouse stocks" ON "public"."warehouse_stocks" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can insert tenant warehouse stocks" ON "public"."warehouse_stocks" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can update tenant warehouse stocks" ON "public"."warehouse_stocks" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can view tenant warehouse stocks" ON "public"."warehouse_stocks" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can delete tenant warehouses" ON "public"."warehouses" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can insert tenant warehouses" ON "public"."warehouses" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can update tenant warehouses" ON "public"."warehouses" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can view tenant warehouses" ON "public"."warehouses" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "tenant_work_orders" ON "public"."work_orders" AS PERMISSIVE FOR ALL TO "authenticated" USING ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((tenant_id = ( SELECT profiles.tenant_id
   FROM profiles
  WHERE (profiles.id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "no_public_api_access" ON "public"."workflow_executions" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "no_public_api_access" ON "public"."workflow_rules" AS RESTRICTIVE FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "Public Access tenant-logos" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((bucket_id = 'tenant-logos'::text));
CREATE POLICY "Public read site-media" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((bucket_id = 'site-media'::text));

-- 5. Browser roles: nothing except these grants
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
GRANT SELECT ON public."profiles" TO authenticated;
GRANT SELECT ON public."support_messages" TO authenticated;

-- 6. Storage buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('site-media', 'site-media', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('site-private', 'site-private', false, 5242880, ARRAY['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('tenant-logos', 'tenant-logos', true, 1048576, ARRAY['image/png', 'image/jpeg']) ON CONFLICT (id) DO NOTHING;

-- 7. Realtime

-- 8. Value checks Prisma can't describe (6)
ALTER TABLE public.employee_letters DROP CONSTRAINT IF EXISTS "employee_letters_owner_check", ADD CONSTRAINT "employee_letters_owner_check" CHECK (((employee_id IS NOT NULL) OR (applicant_id IS NOT NULL)));
ALTER TABLE public.site_items DROP CONSTRAINT IF EXISTS "site_items_kind_check", ADD CONSTRAINT "site_items_kind_check" CHECK ((kind = ANY (ARRAY['portfolio'::text, 'client'::text, 'testimonial'::text, 'stat'::text, 'team'::text, 'job'::text, 'rental_item'::text, 'game'::text])));
ALTER TABLE public.site_items DROP CONSTRAINT IF EXISTS "site_items_status_check", ADD CONSTRAINT "site_items_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text])));
ALTER TABLE public.site_leads DROP CONSTRAINT IF EXISTS "site_leads_kind_check", ADD CONSTRAINT "site_leads_kind_check" CHECK ((kind = ANY (ARRAY['contact'::text, 'quote'::text, 'application'::text])));
ALTER TABLE public.site_leads DROP CONSTRAINT IF EXISTS "site_leads_status_check", ADD CONSTRAINT "site_leads_status_check" CHECK ((status = ANY (ARRAY['new'::text, 'contacted'::text, 'quote_sent'::text, 'won'::text, 'lost'::text, 'spam'::text])));
ALTER TABLE public.site_media DROP CONSTRAINT IF EXISTS "site_media_bucket_check", ADD CONSTRAINT "site_media_bucket_check" CHECK ((bucket = ANY (ARRAY['site-media'::text, 'site-private'::text])));

-- 9. Partial and expression indexes (1)
CREATE UNIQUE INDEX IF NOT EXISTS uq_site_items_kind_slug ON public.site_items USING btree (kind, slug) WHERE (slug IS NOT NULL);
