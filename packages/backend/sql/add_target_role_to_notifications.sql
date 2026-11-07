-- Add target_role column to notifications table to separate Customer, Owner, and Admin notifications
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS target_role TEXT DEFAULT 'all';
CREATE INDEX IF NOT EXISTS idx_notifications_target_role ON notifications(target_role);
