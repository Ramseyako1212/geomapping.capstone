import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

/**
 * PATCH /api/profile/location
 * Updates current coordinates of a customer
 * Body: { latitude, longitude }
 */
router.patch('/location', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { latitude, longitude } = req.body;
    const user_id = req.user!.user_id;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'latitude and longitude are required' });
    }

    // Clear stored coordinates when customer turns GPS off / stops sharing.
    if (latitude === null || longitude === null) {
      const clearPayload: Record<string, unknown> = {
        current_latitude: null,
        current_longitude: null,
        location_updated_at: null,
      };
      let { error: clearErr } = await supabase
        .from('customer_profile')
        .update(clearPayload)
        .eq('user_id', user_id);

      if (clearErr?.code === 'PGRST204' && String(clearErr.message).includes('location_updated_at')) {
        ({ error: clearErr } = await supabase
          .from('customer_profile')
          .update({ current_latitude: null, current_longitude: null })
          .eq('user_id', user_id));
      }

      if (clearErr) throw clearErr;
      return res.json({ success: true, message: 'Location cleared' });
    }

    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'latitude and longitude must be valid numbers' });
    }

    const payload: Record<string, unknown> = {
      current_latitude: lat,
      current_longitude: lng,
      location_updated_at: new Date().toISOString(),
    };

    let { error } = await supabase
      .from('customer_profile')
      .update(payload)
      .eq('user_id', user_id);

    // Older DBs may not have location_updated_at yet — still save lat/lng.
    if (error?.code === 'PGRST204' && String(error.message).includes('location_updated_at')) {
      const { location_updated_at: _, ...fallback } = payload;
      ({ error } = await supabase
        .from('customer_profile')
        .update(fallback)
        .eq('user_id', user_id));
    }

    if (error) throw error;

    res.json({ success: true, message: 'Location updated' });
  } catch (error: any) {
    console.error('Update location error:', error);
    res.status(500).json({ error: error.message || 'Failed to update location' });
  }
});

const NAV_CLEAR_PAYLOAD = {
  nav_shop_id: null,
  nav_route_polyline: null,
  nav_route_distance_m: null,
  nav_route_duration_s: null,
  nav_route_index: null,
  nav_route_selected_at: null,
  nav_route_alternatives: null,
  nav_recommended_index: null,
  nav_is_navigating: false,
};

type ParsedCoord = [number, number];

function parseCoordinatePairs(raw: unknown): ParsedCoord[] {
  if (!Array.isArray(raw)) return [];
  const parsed: ParsedCoord[] = [];
  for (const c of raw) {
    if (!Array.isArray(c) || c.length < 2) continue;
    const lng = Number(c[0]);
    const lat = Number(c[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
    parsed.push([lng, lat]);
  }
  return parsed;
}

function parseRouteAlternatives(raw: unknown): Array<{
  index: number;
  coordinates: ParsedCoord[];
  distance_m: number;
  duration_s: number;
}> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{
    index: number;
    coordinates: ParsedCoord[];
    distance_m: number;
    duration_s: number;
  }> = [];

  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const coordinates = parseCoordinatePairs(item.coordinates);
    if (coordinates.length < 2) continue;
    out.push({
      index: Number.isFinite(Number(item.index)) ? Number(item.index) : out.length,
      coordinates,
      distance_m: Number(item.distance_m) || 0,
      duration_s: Number(item.duration_s) || 0,
    });
  }
  return out;
}

/**
 * PATCH /api/profile/navigation-route
 * Body (choosing): { phase: 'choosing', shop_id, recommended_index, routes: [{index, coordinates, distance_m, duration_s}] }
 * Body (navigating): { phase: 'navigating', shop_id, route_index, coordinates, distance_m, duration_s }
 * Body (clear): { clear: true }
 */
router.patch('/navigation-route', authMiddleware, async (req: Request, res: Response) => {
  try {
    const user_id = req.user!.user_id;

    if (req.body?.clear === true) {
      let { error } = await supabase
        .from('customer_profile')
        .update(NAV_CLEAR_PAYLOAD)
        .eq('user_id', user_id);

      if (error?.code === 'PGRST204') {
        return res.json({ success: true, message: 'Navigation route cleared (columns not migrated yet)' });
      }
      if (error) throw error;
      return res.json({ success: true, message: 'Navigation route cleared' });
    }

    const phase = String(req.body?.phase ?? 'navigating');
    const shop_id = req.body?.shop_id;
    if (!shop_id) {
      return res.status(400).json({ error: 'shop_id is required' });
    }

    if (phase === 'choosing') {
      const routes = parseRouteAlternatives(req.body?.routes);
      if (routes.length === 0) {
        return res.status(400).json({ error: 'routes must contain at least one valid route' });
      }

      const payload = {
        nav_shop_id: String(shop_id),
        nav_route_alternatives: routes,
        nav_recommended_index: Number.isFinite(Number(req.body?.recommended_index))
          ? Number(req.body.recommended_index)
          : 0,
        nav_is_navigating: false,
        nav_route_polyline: null,
        nav_route_distance_m: null,
        nav_route_duration_s: null,
        nav_route_index: null,
        nav_route_selected_at: null,
      };

      let { error } = await supabase
        .from('customer_profile')
        .update(payload)
        .eq('user_id', user_id);

      if (error?.code === 'PGRST204') {
        return res.status(503).json({
          error: 'Navigation route storage is not available. Run add_customer_navigation_route.sql migration.',
        });
      }
      if (error) throw error;

      return res.json({ success: true, message: 'Route options shared with shop' });
    }

    // phase === 'navigating' — customer started navigation; drop other options
    const parsedCoords = parseCoordinatePairs(req.body?.coordinates);
    if (parsedCoords.length < 2) {
      return res.status(400).json({ error: 'coordinates must contain valid lng,lat pairs' });
    }

    const payload = {
      nav_shop_id: String(shop_id),
      nav_route_polyline: parsedCoords,
      nav_route_distance_m: Number(req.body?.distance_m) || 0,
      nav_route_duration_s: Number(req.body?.duration_s) || 0,
      nav_route_index: Number.isFinite(Number(req.body?.route_index)) ? Number(req.body.route_index) : 0,
      nav_route_selected_at: new Date().toISOString(),
      nav_route_alternatives: null,
      nav_recommended_index: null,
      nav_is_navigating: true,
    };

    let { error } = await supabase
      .from('customer_profile')
      .update(payload)
      .eq('user_id', user_id);

    if (error?.code === 'PGRST204') {
      return res.status(503).json({
        error: 'Navigation route storage is not available. Run add_customer_navigation_route.sql migration.',
      });
    }
    if (error) throw error;

    res.json({ success: true, message: 'Navigation route saved' });
  } catch (error: any) {
    console.error('Update navigation route error:', error);
    res.status(500).json({ error: error.message || 'Failed to update navigation route' });
  }
});

export default router;
