-- Migration: Add address column to customer_profile and owner_profile
-- Allows storing user addresses entered during profile setup.

ALTER TABLE customer_profile
  ADD COLUMN IF NOT EXISTS address TEXT;

ALTER TABLE owner_profile
  ADD COLUMN IF NOT EXISTS address TEXT;
