-- Capstone: shop manual status, drying queue stage, vehicle model/color.
-- Run once in Supabase SQL Editor.

-- 1) Owner Open / Busy / Closed override (hours still apply when 'open')
ALTER TABLE shop_profiles
  ADD COLUMN IF NOT EXISTS manual_status TEXT NOT NULL DEFAULT 'open';

ALTER TABLE shop_profiles
  DROP CONSTRAINT IF EXISTS shop_profiles_manual_status_check;

ALTER TABLE shop_profiles
  ADD CONSTRAINT shop_profiles_manual_status_check
  CHECK (manual_status IN ('open', 'busy', 'closed'));

COMMENT ON COLUMN shop_profiles.manual_status IS
  'Owner override: open (hours decide), busy (visible but not accepting bookings), closed (force closed)';

-- 2) Queue stage: Drying & Detailing between In Service and Complete
ALTER TABLE queue DROP CONSTRAINT IF EXISTS queue_queue_status_check;
ALTER TABLE queue
  ADD CONSTRAINT queue_queue_status_check
  CHECK (queue_status IN ('waiting', 'called', 'in_service', 'drying', 'served', 'abandoned'));

-- 3) Vehicle model + color on appointments (plate/type already used in app)
ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS vehicle_model TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_color TEXT;

ALTER TABLE walk_ins
  ADD COLUMN IF NOT EXISTS vehicle_model TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_color TEXT;

NOTIFY pgrst, 'reload schema';
