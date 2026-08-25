-- Prevent two bookings/walk-ins from occupying the same bay in overlapping
-- windows (service duration + shop buffer stored in bay_hold_end).
-- Run in Supabase SQL editor (safe to re-run).

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS bay_hold_end TIMESTAMP WITH TIME ZONE;

ALTER TABLE walk_ins
  ADD COLUMN IF NOT EXISTS bay_hold_end TIMESTAMP WITH TIME ZONE;

UPDATE appointments
SET bay_hold_end = scheduled_datetime + INTERVAL '65 minutes'
WHERE bay_id IS NOT NULL AND bay_hold_end IS NULL;

UPDATE walk_ins
SET bay_hold_end = COALESCE(scheduled_start, entry_datetime) + INTERVAL '65 minutes'
WHERE bay_id IS NOT NULL AND bay_hold_end IS NULL;

ALTER TABLE appointments
  DROP CONSTRAINT IF EXISTS appointments_bay_no_overlap;
ALTER TABLE appointments
  ADD CONSTRAINT appointments_bay_no_overlap
  EXCLUDE USING gist (
    bay_id WITH =,
    tstzrange(scheduled_datetime, bay_hold_end, '[)') WITH &&
  )
  WHERE (bay_id IS NOT NULL AND bay_hold_end IS NOT NULL AND status IN ('booked', 'confirmed', 'in_progress'));

ALTER TABLE walk_ins
  DROP CONSTRAINT IF EXISTS walk_ins_bay_no_overlap;
ALTER TABLE walk_ins
  ADD CONSTRAINT walk_ins_bay_no_overlap
  EXCLUDE USING gist (
    bay_id WITH =,
    tstzrange(COALESCE(scheduled_start, entry_datetime), bay_hold_end, '[)') WITH &&
  )
  WHERE (bay_id IS NOT NULL AND bay_hold_end IS NOT NULL AND status IN ('waiting', 'in_progress'));
