-- Shop gallery for map carousel (owner + customer photos per shop)
-- Run once in Supabase → SQL Editor, then wait ~30s or restart the API.

CREATE TABLE IF NOT EXISTS shop_gallery_photos (
    photo_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    customer_id UUID REFERENCES customer_profile(customer_id) ON DELETE SET NULL,
    photo_url TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shop_gallery_photos_shop_id ON shop_gallery_photos(shop_id);
CREATE INDEX IF NOT EXISTS idx_shop_gallery_photos_created ON shop_gallery_photos(shop_id, created_at DESC);

ALTER TABLE shop_gallery_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_read_shop_gallery ON shop_gallery_photos;
CREATE POLICY public_read_shop_gallery ON shop_gallery_photos
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS deny_anon_shop_gallery_write ON shop_gallery_photos;
CREATE POLICY deny_anon_shop_gallery_write ON shop_gallery_photos
  FOR INSERT TO anon WITH CHECK (false);

DROP POLICY IF EXISTS deny_anon_shop_gallery_update ON shop_gallery_photos;
CREATE POLICY deny_anon_shop_gallery_update ON shop_gallery_photos
  FOR UPDATE TO anon USING (false);

DROP POLICY IF EXISTS deny_anon_shop_gallery_delete ON shop_gallery_photos;
CREATE POLICY deny_anon_shop_gallery_delete ON shop_gallery_photos
  FOR DELETE TO anon USING (false);

-- Refresh PostgREST schema cache (fixes "Could not find table in schema cache")
NOTIFY pgrst, 'reload schema';
