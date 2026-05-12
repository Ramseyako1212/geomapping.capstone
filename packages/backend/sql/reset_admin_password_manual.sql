-- Manual admin password reset (run once in Supabase SQL Editor).
--
-- This sets password_hash for all rows where role = 'admin' to a bcrypt-10
-- hash generated with the same algorithm as packages/backend (bcrypt, 10 rounds).
-- After running, sign in at the admin web app with the password you requested
-- offline (do not store plaintext in git).
--
-- Also clears refresh tokens for those users so old sessions cannot refresh.

UPDATE users
SET password_hash = '$2b$10$G.pDSWwQU7X2ppOYCOWMA.Fw3W20wtSwezx5iTQ4vsNxxjY7CFoNy'
WHERE role = 'admin';

DELETE FROM refresh_tokens
WHERE user_id IN (SELECT user_id FROM users WHERE role = 'admin');
