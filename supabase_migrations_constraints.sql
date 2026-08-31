-- WASHQUEUE Validation Constraints Migration
-- Run this in the Supabase SQL Editor to enforce data integrity

-- 0. Email/password sign-up (customer + owner) — run this FIRST if mobile email register fails
ALTER TABLE users DROP CONSTRAINT IF EXISTS auth_check;
ALTER TABLE users ADD CONSTRAINT auth_check CHECK (
  (role = 'admin' AND password_hash IS NOT NULL AND google_id IS NULL)
  OR (role IN ('customer', 'owner') AND google_id IS NOT NULL AND password_hash IS NULL)
  OR (role IN ('customer', 'owner') AND password_hash IS NOT NULL AND google_id IS NULL)
);

-- 1. Sanitize existing data (Convert 09... to +639...)
UPDATE customer_profile SET contact_number = '+63' || SUBSTRING(contact_number FROM 2) WHERE contact_number LIKE '09%' AND length(contact_number) = 11;
UPDATE owner_profile SET contact_number = '+63' || SUBSTRING(contact_number FROM 2) WHERE contact_number LIKE '09%' AND length(contact_number) = 11;
UPDATE admin_profile SET contact_number = '+63' || SUBSTRING(contact_number FROM 2) WHERE contact_number LIKE '09%' AND length(contact_number) = 11;
UPDATE pending_shop_registrations SET contact_number = '+63' || SUBSTRING(contact_number FROM 2) WHERE contact_number LIKE '09%' AND length(contact_number) = 11;
UPDATE shop_profiles SET contact_number = '+63' || SUBSTRING(contact_number FROM 2) WHERE contact_number LIKE '09%' AND length(contact_number) = 11;
UPDATE walk_ins SET customer_contact = '+63' || SUBSTRING(customer_contact FROM 2) WHERE customer_contact LIKE '09%' AND length(customer_contact) = 11;
UPDATE employees SET contact_number = '+63' || SUBSTRING(contact_number FROM 2) WHERE contact_number LIKE '09%' AND length(contact_number) = 11;

-- 2. Apply strict format check constraints (+639XXXXXXXXX)
ALTER TABLE customer_profile ADD CONSTRAINT chk_customer_contact CHECK (contact_number IS NULL OR contact_number ~ '^\+639\d{9}$');
ALTER TABLE owner_profile ADD CONSTRAINT chk_owner_contact CHECK (contact_number IS NULL OR contact_number ~ '^\+639\d{9}$');
ALTER TABLE admin_profile ADD CONSTRAINT chk_admin_contact CHECK (contact_number IS NULL OR contact_number ~ '^\+639\d{9}$');
ALTER TABLE pending_shop_registrations ADD CONSTRAINT chk_pending_shop_contact CHECK (contact_number ~ '^\+639\d{9}$');
ALTER TABLE shop_profiles ADD CONSTRAINT chk_shop_contact CHECK (contact_number ~ '^\+639\d{9}$');
ALTER TABLE walk_ins ADD CONSTRAINT chk_walkin_contact CHECK (customer_contact IS NULL OR customer_contact ~ '^\+639\d{9}$');
ALTER TABLE employees ADD CONSTRAINT chk_employee_contact CHECK (contact_number IS NULL OR contact_number ~ '^\+639\d{9}$');

-- 3. Apply business logic constraints
ALTER TABLE shop_profiles ADD CONSTRAINT chk_queue_capacity CHECK (queue_capacity IS NULL OR queue_capacity > 0);
ALTER TABLE services ADD CONSTRAINT chk_service_price CHECK (price >= 0);
