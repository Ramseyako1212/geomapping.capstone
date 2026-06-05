-- Multiple photos per restroom / peso vendo map node (swipe gallery on app + map).
-- Run in Supabase SQL Editor (safe to re-run).

CREATE TABLE IF NOT EXISTS infrastructure_gallery_photos (
    photo_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    layer_id UUID NOT NULL REFERENCES add_on_map_layers(layer_id) ON DELETE CASCADE,
    photo_url TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_infra_gallery_layer_id ON infrastructure_gallery_photos(layer_id);
CREATE INDEX IF NOT EXISTS idx_infra_gallery_sort ON infrastructure_gallery_photos(layer_id, sort_order);

ALTER TABLE infrastructure_gallery_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_read_infra_gallery ON infrastructure_gallery_photos;
CREATE POLICY public_read_infra_gallery ON infrastructure_gallery_photos
    FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS deny_anon_infra_gallery_write ON infrastructure_gallery_photos;
CREATE POLICY deny_anon_infra_gallery_write ON infrastructure_gallery_photos
    FOR INSERT TO anon WITH CHECK (false);
