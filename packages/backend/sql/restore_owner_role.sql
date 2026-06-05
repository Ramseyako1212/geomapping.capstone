-- Restore owner access when users.role was switched to customer but owner_profile still exists.
-- Run in Supabase SQL editor. Adjust the email filter as needed.

-- 1) Preview affected accounts
SELECT
  u.user_id,
  u.email,
  u.role AS current_role,
  op.owner_id,
  op.full_name,
  op.registration_status,
  abr.business_id,
  sp.shop_id,
  sp.shop_name
FROM users u
JOIN owner_profile op ON op.user_id = u.user_id
LEFT JOIN approved_business_records abr ON abr.owner_id = op.owner_id
LEFT JOIN shop_profiles sp ON sp.business_id = abr.business_id
WHERE u.role <> 'owner'
ORDER BY u.email;

-- 2) Restore a specific owner by email (uncomment and set email)
-- UPDATE users
-- SET role = 'owner', updated_at = NOW()
-- WHERE email = 'rinsoma67@gmail.com'
--   AND user_id IN (
--     SELECT user_id FROM owner_profile
--   );

-- 3) Verify after restore
-- SELECT user_id, email, role, is_active
-- FROM users
-- WHERE email = 'rinsoma67@gmail.com';
