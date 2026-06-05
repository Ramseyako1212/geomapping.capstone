-- WASHQUEUE: Remove ONE shop registration + map pin + related queue data.
--
-- Run in Supabase SQL Editor (or psql). DESTRUCTIVE — backup first if needed.
--
-- Default target (from your admin verification screen):
--   pending_id: 7fde31e3-c9dc-4ca8-997e-7e243ce2f8dd
--   shop:       ramsey carwash / bacolod
--   owner:      rcinsoma.chmsu@gmail.com
--
-- Does NOT delete uploaded files in Storage buckets (permit/ID photos). Remove those
-- manually in Supabase Storage if required.
--
-- Set remove_owner_login to TRUE to also delete the owner users row (and cascade
-- owner_profile). Set FALSE to only remove shop/map/queue data and keep the login.

BEGIN;

DO $$
DECLARE
  target_pending_id uuid := '7fde31e3-c9dc-4ca8-997e-7e243ce2f8dd';
  remove_owner_login boolean := TRUE;
  target_owner_email text := 'rcinsoma.chmsu@gmail.com';

  v_shop_id uuid;
  v_business_id uuid;
  v_owner_id uuid;
  v_user_id uuid;
  v_shop_name text;
BEGIN
  SELECT
    psr.shop_name,
    psr.owner_id,
    abr.business_id,
    sp.shop_id,
    op.user_id
  INTO
    v_shop_name,
    v_owner_id,
    v_business_id,
    v_shop_id,
    v_user_id
  FROM pending_shop_registrations psr
  LEFT JOIN approved_business_records abr ON abr.pending_id = psr.pending_id
  LEFT JOIN shop_profiles sp ON sp.business_id = abr.business_id
  LEFT JOIN owner_profile op ON op.owner_id = psr.owner_id
  WHERE psr.pending_id = target_pending_id;

  IF v_shop_id IS NULL AND v_owner_id IS NULL THEN
    SELECT sp.shop_id, sp.shop_name, abr.business_id, abr.owner_id, op.user_id
    INTO v_shop_id, v_shop_name, v_business_id, v_owner_id, v_user_id
    FROM shop_profiles sp
    LEFT JOIN approved_business_records abr ON abr.business_id = sp.business_id
    LEFT JOIN owner_profile op ON op.owner_id = abr.owner_id
    WHERE sp.shop_name ILIKE '%ramsey%carwash%'
    LIMIT 1;
  END IF;

  IF v_shop_id IS NULL AND v_owner_id IS NULL THEN
    RAISE EXCEPTION 'No row found for pending_id % or shop name ramsey carwash. Edit the UUID at the top of this script.', target_pending_id;
  END IF;

  RAISE NOTICE 'Removing shop "%" shop_id=% business_id=% owner_id=% user_id=%',
    COALESCE(v_shop_name, '(unknown)'), v_shop_id, v_business_id, v_owner_id, v_user_id;

  IF v_shop_id IS NOT NULL THEN
    -- Children with RESTRICT or deep FK chains (delete before shop_profiles)
    DELETE FROM analysis_results WHERE shop_id = v_shop_id;
    DELETE FROM feedbacks WHERE shop_id = v_shop_id;
    DELETE FROM point_transactions WHERE shop_id = v_shop_id;
    DELETE FROM service_records WHERE shop_id = v_shop_id;
    DELETE FROM queue WHERE shop_id = v_shop_id;
    DELETE FROM walk_ins WHERE shop_id = v_shop_id;
    DELETE FROM appointments WHERE shop_id = v_shop_id;
    DELETE FROM employees WHERE shop_id = v_shop_id;
    DELETE FROM operating_hours WHERE shop_id = v_shop_id;
    DELETE FROM services WHERE shop_id = v_shop_id;
    DELETE FROM shop_gallery_photos WHERE shop_id = v_shop_id;
    DELETE FROM announcements WHERE shop_id = v_shop_id;

    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'saved_shops'
    ) THEN
      DELETE FROM saved_shops WHERE shop_id = v_shop_id;
    END IF;

    DELETE FROM shop_profiles WHERE shop_id = v_shop_id;
    RAISE NOTICE 'Deleted shop_profiles %', v_shop_id;
  END IF;

  IF v_business_id IS NOT NULL THEN
    DELETE FROM approved_business_records WHERE business_id = v_business_id;
    RAISE NOTICE 'Deleted approved_business_records %', v_business_id;
  END IF;

  DELETE FROM pending_shop_registrations WHERE pending_id = target_pending_id;
  RAISE NOTICE 'Deleted pending_shop_registrations %', target_pending_id;

  IF remove_owner_login THEN
    IF v_user_id IS NOT NULL THEN
      DELETE FROM users WHERE user_id = v_user_id AND role = 'owner';
      RAISE NOTICE 'Deleted owner user %', v_user_id;
    ELSIF target_owner_email IS NOT NULL AND length(trim(target_owner_email)) > 0 THEN
      DELETE FROM users WHERE lower(email) = lower(target_owner_email) AND role = 'owner';
      RAISE NOTICE 'Deleted owner user by email %', target_owner_email;
    END IF;
  ELSE
    RAISE NOTICE 'Owner login kept (remove_owner_login = FALSE)';
  END IF;
END $$;

COMMIT;

-- ── Sanity checks (should return 0 rows) ─────────────────────────────────────
SELECT 'pending' AS check_type, pending_id, shop_name, status
FROM pending_shop_registrations
WHERE pending_id = '7fde31e3-c9dc-4ca8-997e-7e243ce2f8dd';

SELECT 'shop' AS check_type, shop_id, shop_name
FROM shop_profiles
WHERE shop_name ILIKE '%ramsey%carwash%';

SELECT 'owner_user' AS check_type, user_id, email, role
FROM users
WHERE lower(email) = lower('rcinsoma.chmsu@gmail.com');

-- ── FALLBACK: if pending_id changed, run this block instead (edit shop name) ─
-- BEGIN;
-- DO $$
-- DECLARE v_shop_id uuid;
-- BEGIN
--   SELECT shop_id INTO v_shop_id FROM shop_profiles WHERE shop_name ILIKE '%ramsey%carwash%' LIMIT 1;
--   IF v_shop_id IS NULL THEN RAISE EXCEPTION 'Shop not found'; END IF;
--   DELETE FROM analysis_results WHERE shop_id = v_shop_id;
--   DELETE FROM feedbacks WHERE shop_id = v_shop_id;
--   DELETE FROM point_transactions WHERE shop_id = v_shop_id;
--   DELETE FROM service_records WHERE shop_id = v_shop_id;
--   DELETE FROM queue WHERE shop_id = v_shop_id;
--   DELETE FROM walk_ins WHERE shop_id = v_shop_id;
--   DELETE FROM appointments WHERE shop_id = v_shop_id;
--   DELETE FROM employees WHERE shop_id = v_shop_id;
--   DELETE FROM operating_hours WHERE shop_id = v_shop_id;
--   DELETE FROM services WHERE shop_id = v_shop_id;
--   DELETE FROM shop_gallery_photos WHERE shop_id = v_shop_id;
--   DELETE FROM announcements WHERE shop_id = v_shop_id;
--   DELETE FROM shop_profiles WHERE shop_id = v_shop_id;
-- END $$;
-- DELETE FROM users WHERE lower(email) = lower('rcinsoma.chmsu@gmail.com') AND role = 'owner';
-- COMMIT;
