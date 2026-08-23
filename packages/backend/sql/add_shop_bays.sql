-- Shop washing bays: named bays, per-booking assignment, buffer between jobs.
-- Run in Supabase SQL editor (safe to re-run).

ALTER TABLE shop_profiles
  ADD COLUMN IF NOT EXISTS washing_bays INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS bay_buffer_minutes INTEGER NOT NULL DEFAULT 5;

ALTER TABLE shop_profiles
  DROP CONSTRAINT IF EXISTS chk_washing_bays;
ALTER TABLE shop_profiles
  ADD CONSTRAINT chk_washing_bays CHECK (washing_bays >= 1);

ALTER TABLE shop_profiles
  DROP CONSTRAINT IF EXISTS chk_bay_buffer_minutes;
ALTER TABLE shop_profiles
  ADD CONSTRAINT chk_bay_buffer_minutes CHECK (bay_buffer_minutes >= 0 AND bay_buffer_minutes <= 60);

CREATE TABLE IF NOT EXISTS shop_bays (
  bay_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
  bay_number INTEGER NOT NULL,
  label TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE (shop_id, bay_number)
);
CREATE INDEX IF NOT EXISTS idx_shop_bays_shop_id ON shop_bays(shop_id);

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS bay_id UUID REFERENCES shop_bays(bay_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_appointments_bay_id ON appointments(bay_id);

ALTER TABLE walk_ins
  ADD COLUMN IF NOT EXISTS bay_id UUID REFERENCES shop_bays(bay_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS scheduled_start TIMESTAMP WITH TIME ZONE;
CREATE INDEX IF NOT EXISTS idx_walk_ins_bay_id ON walk_ins(bay_id);
