-- Email verification OTP tokens (register / verify-email / verify-otp).
-- Run in Supabase SQL Editor if the API logs:
--   "Could not find the table 'public.email_verification_tokens' in the schema cache"

CREATE TABLE IF NOT EXISTS email_verification_tokens (
    verification_token_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token TEXT NOT NULL,
    email TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    verified_at TIMESTAMP WITH TIME ZONE NULL
);

CREATE INDEX IF NOT EXISTS idx_email_verification_user_id ON email_verification_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_email_verification_token ON email_verification_tokens(token);
CREATE INDEX IF NOT EXISTS idx_email_verification_email ON email_verification_tokens(email);
CREATE INDEX IF NOT EXISTS idx_email_verification_expires_at ON email_verification_tokens(expires_at);

ALTER TABLE email_verification_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_anon_email_verification_tokens ON email_verification_tokens;
CREATE POLICY deny_anon_email_verification_tokens ON email_verification_tokens FOR ALL TO anon USING (false);

NOTIFY pgrst, 'reload schema';
