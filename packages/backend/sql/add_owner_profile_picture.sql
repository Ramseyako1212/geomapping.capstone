-- Owner profile photos. customer_profile already has profile_image_url.
-- Without this column, saving an owner photo returns
-- "column owner_profile.profile_picture does not exist".
ALTER TABLE owner_profile
  ADD COLUMN IF NOT EXISTS profile_picture TEXT;
