-- One account per email: allow customer/owner to have password AND/OR Google linked.
-- Admin remains password-only (no Google).
-- Run once in Supabase SQL Editor, or:
--   npx ts-node --transpile-only src/scripts/fix_auth_check_constraint.ts

ALTER TABLE users DROP CONSTRAINT IF EXISTS auth_check;

ALTER TABLE users ADD CONSTRAINT auth_check CHECK (
  (role = 'admin' AND password_hash IS NOT NULL AND google_id IS NULL)
  OR (
    role IN ('customer', 'owner')
    AND (password_hash IS NOT NULL OR google_id IS NOT NULL)
  )
);
