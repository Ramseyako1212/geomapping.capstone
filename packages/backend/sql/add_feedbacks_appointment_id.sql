-- Link customer reviews to a specific appointment so "Review Submitted" persists
-- after new bookings (fixes has_feedback false positives/negatives).

ALTER TABLE feedbacks
  ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES appointments(appointment_id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_feedbacks_appointment_id_unique
  ON feedbacks(appointment_id)
  WHERE appointment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_feedbacks_appointment_id
  ON feedbacks(appointment_id);

-- Refresh PostgREST schema cache (fixes "Could not find column in schema cache")
NOTIFY pgrst, 'reload schema';
