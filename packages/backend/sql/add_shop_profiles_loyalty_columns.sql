-- Align live `shop_profiles` with supabase_schema.sql (loyalty / reward columns).
-- Run once in Supabase SQL Editor if admin owner drawer fails with:
--   column shop_profiles.reward_type does not exist
--
-- The backend also falls back automatically if these columns are missing; running
-- this migration restores full loyalty data in the admin UI.

ALTER TABLE shop_profiles
  ADD COLUMN IF NOT EXISTS grants_reward_points BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS accepts_point_redemption BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS min_points_for_redemption INTEGER DEFAULT 100,
  ADD COLUMN IF NOT EXISTS reward_type TEXT DEFAULT 'points',
  ADD COLUMN IF NOT EXISTS reward_value NUMERIC DEFAULT 10;

NOTIFY pgrst, 'reload schema';
