-- Queue: up to 5 staff UUIDs per entry (JSON array), assigned when customer is "On Site" (called).
-- Run in Supabase SQL editor or via migration tooling.

ALTER TABLE queue
  ADD COLUMN IF NOT EXISTS assigned_staff_ids jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN queue.assigned_staff_ids IS 'Array of employee_id UUIDs (max 5) assigned while customer is on-site; must reference active employees for this shop.';
