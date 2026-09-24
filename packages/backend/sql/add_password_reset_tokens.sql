-- Password reset tokens (forgot-password / reset-password).
-- Run once in Supabase SQL Editor if the API logs:
--   "Could not find the table 'public.password_reset_tokens' in the schema cache"
-- The API also accepts signed JWT reset links when this table is missing.

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    reset_token_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE NULL
);

CREATE INDEX IF NOT EXISTS idx_password_reset_user_id ON password_reset_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_password_reset_token ON password_reset_tokens(token);
CREATE INDEX IF NOT EXISTS idx_password_reset_expires_at ON password_reset_tokens(expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_password_reset_single_active
  ON password_reset_tokens(user_id)
  WHERE used_at IS NULL;

ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_anon_reset_tokens ON password_reset_tokens;
CREATE POLICY deny_anon_reset_tokens ON password_reset_tokens FOR ALL TO anon USING (false);

NOTIFY pgrst, 'reload schema';
