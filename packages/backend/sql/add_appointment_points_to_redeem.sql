-- Appointments: customer-locked partial-discount redemption (separate from
-- the existing `points_spent` column which records full pay-with-points).
-- The customer chooses a value (multiple of 10, max 100 = 10% off) on the
-- booking form. The value is stored here and read by the owner-queue
-- "Service Complete" handler to apply the discount and deduct points.
-- Run in Supabase SQL editor or via migration tooling.

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS points_to_redeem INTEGER NOT NULL DEFAULT 0;

COMMENT ON COLUMN appointments.points_to_redeem IS
  'Customer-locked loyalty points to redeem for a partial discount (10 pts = 1%, max 100 pts = 10%). Deducted from rewards.current_balance only when queue transitions to served.';

NOTIFY pgrst, 'reload schema';
