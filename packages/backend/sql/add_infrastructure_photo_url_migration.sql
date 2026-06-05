-- Add optional photo URL for public restrooms and peso vendo map nodes.
-- Run in Supabase SQL Editor (safe to run multiple times).

ALTER TABLE add_on_map_layers
ADD COLUMN IF NOT EXISTS photo_url TEXT;

COMMENT ON COLUMN add_on_map_layers.photo_url IS 'Public image URL (Supabase storage or CDN) shown in admin and map popups';
