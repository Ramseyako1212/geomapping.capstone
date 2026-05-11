-- Adds the missing `location_updated_at` column to customer_profile.
--
-- Background
-- ----------
-- The application code already declares (supabase_schema.sql) and writes
-- (packages/backend/src/routes/profile.ts) this column, and the admin
-- user-details endpoint (packages/backend/src/routes/admin.ts) selects it.
-- Live Supabase databases that were provisioned before this column was
-- introduced will throw PostgREST error 42703 ("column does not exist").
--
-- Run this migration once in the Supabase SQL editor. The IF NOT EXISTS
-- guard makes it safe to re-run.

ALTER TABLE customer_profile
  ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMP WITH TIME ZONE;

COMMENT ON COLUMN customer_profile.location_updated_at IS
  'Last time the customer broadcast their device location (set by /api/profile).';

NOTIFY pgrst, 'reload schema';
