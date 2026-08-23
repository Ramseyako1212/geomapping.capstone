-- Persist the route a customer chose before starting navigation.
-- Owners read this when monitoring live location for a queue entry.

ALTER TABLE customer_profile
  ADD COLUMN IF NOT EXISTS nav_shop_id UUID REFERENCES shop_profiles(shop_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS nav_route_polyline JSONB,
  ADD COLUMN IF NOT EXISTS nav_route_distance_m NUMERIC,
  ADD COLUMN IF NOT EXISTS nav_route_duration_s NUMERIC,
  ADD COLUMN IF NOT EXISTS nav_route_index INTEGER,
  ADD COLUMN IF NOT EXISTS nav_route_selected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS nav_route_alternatives JSONB,
  ADD COLUMN IF NOT EXISTS nav_recommended_index INTEGER,
  ADD COLUMN IF NOT EXISTS nav_is_navigating BOOLEAN DEFAULT FALSE;

COMMENT ON COLUMN customer_profile.nav_route_polyline IS
  'GeoJSON-style [[lng,lat],...] polyline for the customer-selected driving route';

COMMENT ON COLUMN customer_profile.nav_route_alternatives IS
  'While customer is choosing: array of {index, coordinates, distance_m, duration_s}. Cleared when navigation starts.';
