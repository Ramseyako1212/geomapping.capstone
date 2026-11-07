-- WASHQUEUE: Clear all application data; keep admin account(s).
--
-- Run in Supabase SQL Editor (or psql connected to your DB).
-- DESTRUCTIVE — export/backup first if you need to recover anything.
--
-- Keeps:
--   - users WHERE role = 'admin'
--   - admin_profile rows for those users
--   - sentiment_lexicon / descriptive_lexicon (reference data)
--
-- Skips any table that does not exist in your project (e.g. refresh_tokens).

BEGIN;

DO $$
DECLARE
  candidate_tables text[] := ARRAY[
    'analysis_results',
    'feedbacks',
    'point_transactions',
    'customer_shop_rewards',
    'rewards',
    'service_records',
    'queue',
    'walk_ins',
    'appointments',
    'employees',
    'operating_hours',
    'services',
    'shop_gallery_photos',
    'shop_profiles',
    'approved_business_records',
    'pending_shop_registrations',
    'announcements',
    'infrastructure_gallery_photos',
    'add_on_map_layers',
    'notifications',
    'system_logs',
    'audit_logs',
    'refresh_tokens',
    'password_reset_tokens',
    'email_verification_tokens',
    'customer_profile',
    'owner_profile',
    'saved_shops'
  ];
  existing_tables text[];
  truncate_sql text;
  t text;
BEGIN
  existing_tables := ARRAY[]::text[];

  FOREACH t IN ARRAY candidate_tables
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = t
    ) THEN
      existing_tables := array_append(existing_tables, t);
    ELSE
      RAISE NOTICE 'Skipping missing table: %', t;
    END IF;
  END LOOP;

  IF array_length(existing_tables, 1) IS NULL THEN
    RAISE NOTICE 'No candidate tables found to truncate.';
  ELSE
    truncate_sql := 'TRUNCATE TABLE '
      || array_to_string(
           ARRAY(SELECT quote_ident(x) FROM unnest(existing_tables) AS x),
           ', '
         )
      || ' RESTART IDENTITY CASCADE';
    RAISE NOTICE 'Running: %', truncate_sql;
    EXECUTE truncate_sql;
  END IF;
END $$;

-- Remove every non-admin login
DELETE FROM users
WHERE role <> 'admin';

COMMIT;

-- Sanity check
SELECT COUNT(*) AS admin_users FROM users WHERE role = 'admin';
SELECT COUNT(*) AS remaining_non_admin FROM users WHERE role <> 'admin';
