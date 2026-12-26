-- Website → Games: site_items may also hold games. The live database limits the
-- list kinds with this check (it isn't in 0_baseline, so it may not exist here).
ALTER TABLE "site_items" DROP CONSTRAINT IF EXISTS "site_items_kind_check";
ALTER TABLE "site_items" ADD CONSTRAINT "site_items_kind_check"
  CHECK ("kind" IN ('portfolio', 'client', 'testimonial', 'stat', 'team', 'job', 'rental_item', 'game'));
