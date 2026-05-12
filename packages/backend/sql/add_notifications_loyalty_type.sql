-- Allow notifications.type = 'loyalty' (post-service stamp / milestone messages).
-- Without this CHECK value, Postgres rejects inserts and customers miss alerts.
--
-- Run once in Supabase SQL Editor.

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;

ALTER TABLE notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('appointment', 'queue', 'announcement', 'system', 'loyalty'));

NOTIFY pgrst, 'reload schema';
