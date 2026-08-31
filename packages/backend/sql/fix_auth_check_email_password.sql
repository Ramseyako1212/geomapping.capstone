-- Allow customer/owner accounts with email+password OR Google (not both).
-- Run once in Supabase SQL Editor if email sign-up fails with auth_check.

ALTER TABLE users DROP CONSTRAINT IF EXISTS auth_check;

ALTER TABLE users ADD CONSTRAINT auth_check CHECK (
  (role = 'admin' AND password_hash IS NOT NULL AND google_id IS NULL)
  OR (role IN ('customer', 'owner') AND google_id IS NOT NULL AND password_hash IS NULL)
  OR (role IN ('customer', 'owner') AND password_hash IS NOT NULL AND google_id IS NULL)
);
