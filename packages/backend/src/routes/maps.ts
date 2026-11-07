import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { enrichLayersWithGallery } from '../utils/infrastructure-gallery';
import { enrichShopsWithGallery, isShopGalleryTableMissing } from '../utils/shop-gallery';
import { computeShopIsOpen, getShopQueueCapacity } from '../utils/shop-hours';
import { getActiveOwnerProfileIds, isShopVisibleToPublic } from '../utils/shop-visibility';
import {
  uniqueLabelsCaseInsensitive,
  sanitizePublicAddress,
  isPlaceholderPublicShop,
  preferCompleteNearbyShops,
  resolveCateredVehicles,
} from '../utils/map-public';
import { parseServiceCatalog } from '../utils/service-catalog';

const router = Router();

/**
 * GET /api/maps/shops
 * Public/user-facing map endpoint: returns only approved live shops with queue load.
 */
router.get('/shops', async (req: Request, res: Response) => {
  try {
    console.log('📡 [Maps] GET /shops request received');
    // Check if user is logged in to fetch 'is_saved' status
    let authenticatedUserId: string | null = null;
    try {
      const authHeader = req.headers.authorization;
      if (authHeader) {
        console.log('🔑 [Maps] Found auth header, identifying user...');
        const { data: { user } } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
        authenticatedUserId = user?.id || null;
        console.log('✅ [Maps] User identified:', authenticatedUserId);
      }
    } catch (e) {
      console.log('⚠️ [Maps] Auth check failed (guest access):', e);
    }

    console.log('🔍 [Maps] Step 1: Fetching approved businesses...');
    // Step 1: Fetch all approved business records to get the set of approved business_ids
    const { data: approvedRecords, error: approvedError } = await supabase
      .from('approved_business_records')
      .select('business_id, owner_id');

    if (approvedError) {
      throw approvedError;
    }

    const activeOwnerIds = await getActiveOwnerProfileIds();
    const visibleApproved = (approvedRecords || []).filter((row: any) =>
      activeOwnerIds.has(row.owner_id as string)
    );
    const approvedBusinessIds = visibleApproved.map((row: any) => row.business_id);
    console.log(
      `✅ [Maps] ${approvedBusinessIds.length} shops visible (${(approvedRecords || []).length - visibleApproved.length} hidden: suspended owner)`
    );

    // If there are no approved businesses at all, return empty markers
    if (approvedBusinessIds.length === 0) {
      return res.json({ success: true, markers: [] });
    }

    console.log('🔍 [Maps] Step 2: Fetching shop profiles...');
    // Step 2: Fetch ONLY shops that belong to an approved business with active owner
    const { data: shopRows, error: shopError } = await supabase
      .from('shop_profiles')
      .select('shop_id, business_id, shop_name, shop_address, latitude, longitude, contact_number, queue_capacity, washing_bays, shop_photo_url, updated_at, created_at, manual_status')
      .in('business_id', approvedBusinessIds)
      .not('latitude', 'is', null)       // Skip shops with missing coordinates
      .not('longitude', 'is', null)
      .order('updated_at', { ascending: false });

    if (shopError) {
      throw shopError;
    }

    const enrichedShopRows = await enrichShopsWithGallery(shopRows || []);
    const shopPhotoUrlsById = new Map(
      enrichedShopRows.map((s) => [s.shop_id, s.photo_urls ?? []] as const)
    );

    const shopIds = enrichedShopRows.map((s: any) => s.shop_id);
    const ownerIds = Array.from(new Set(visibleApproved.map((row: any) => row.owner_id)));

    // Step 3-7: Parallelize independent lookups
    console.log(`🚀 [Maps] Parallelizing lookups for ${shopIds.length} shops...`);
    
    const [
      { data: queueCounts, error: queueError },
      { data: ownerRows, error: ownerError },
      { data: ratingsData },
      { data: allHours },
      { data: savedData },
      { data: allServices },
    ] = await Promise.all([
      // Step 3: Queue counts
      supabase
        .from('queue')
        .select('shop_id, queue_status')
        .in('shop_id', shopIds)
        .in('queue_status', ['waiting', 'called', 'in_service']),
      
      // Step 4: Owner profiles
      supabase
        .from('owner_profile')
        .select('owner_id, full_name')
        .in('owner_id', ownerIds.length > 0 ? ownerIds : ['00000000-0000-0000-0000-000000000000']),
      
      // Step 5: Ratings
      supabase
        .from('feedbacks')
        .select('shop_id, emoji_rating')
        .in('shop_id', shopIds),
      
      // Step 6: Operating hours
      supabase
        .from('operating_hours')
        .select('*')
        .in('shop_id', shopIds),
      
      // Step 7: Saved status (only if authenticated)
      authenticatedUserId 
        ? supabase.from('saved_shops').select('shop_id').eq('user_id', authenticatedUserId)
        : Promise.resolve({ data: [], error: null }),

      // Step 8: Active service names (for map search by service)
      shopIds.length > 0
        ? supabase
            .from('services')
            .select('shop_id, service_name')
            .in('shop_id', shopIds)
            .eq('is_active', true)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (queueError) throw queueError;
    if (ownerError) throw ownerError;

    // Process Step 3: Queue map
    const countMap = new Map<string, number>();
    (queueCounts || []).forEach((q: any) => {
      countMap.set(q.shop_id, (countMap.get(q.shop_id) || 0) + 1);
    });

    // Process Step 4: Owner map
    const businessById = new Map(visibleApproved.map((row: any) => [row.business_id, row]));
    const ownerById = new Map((ownerRows || []).map((row: any) => [row.owner_id, row]));

    // Process Step 5: Rating map (Standard numeric star average: e.g. 4.8, 4.5)
    const ratingMap = new Map<string, { avg: string; count: number }>();
    if (ratingsData && ratingsData.length > 0) {
      const shopScores: Record<string, { sum: number; count: number }> = {};
      ratingsData.forEach((r: any) => {
        const val = (r.emoji_rating || '').toString().trim();
        if (!val) return;
        let score = 0;
        const num = parseFloat(val);
        if (!isNaN(num) && num >= 1 && num <= 5) {
          score = num;
        } else if (val === 'Excellent') score = 5;
        else if (val === 'Good') score = 4;
        else if (val === 'Neutral' || val === 'Fair') score = 3;
        else if (val === 'Poor') score = 2;
        else if (val === 'Very Poor') score = 1;

        if (score > 0) {
          if (!shopScores[r.shop_id]) shopScores[r.shop_id] = { sum: 0, count: 0 };
          shopScores[r.shop_id].sum += score;
          shopScores[r.shop_id].count += 1;
        }
      });
      Object.entries(shopScores).forEach(([shopId, stats]) => {
        const avg = (stats.sum / stats.count).toFixed(1);
        ratingMap.set(shopId, { avg, count: stats.count });
      });
    }

    // Process Step 6: Operating hours map
    const hoursByShop = new Map<string, any[]>();
    (allHours || []).forEach(h => {
      const list = hoursByShop.get(h.shop_id) || [];
      list.push(h);
      hoursByShop.set(h.shop_id, list);
    });

    // Process Step 7: Saved status set
    const savedShopIds = new Set<string>();
    (savedData || []).forEach((s: any) => savedShopIds.add(s.shop_id));

    // Process Step 8: Service names grouped by shop
    const serviceNamesByShop = new Map<string, string[]>();
    (allServices || []).forEach((row: any) => {
      const name = String(row.service_name ?? '').trim();
      if (!name) return;
      const list = serviceNamesByShop.get(row.shop_id) || [];
      list.push(name);
      serviceNamesByShop.set(row.shop_id, list);
    });

    console.log('🛠️ [Maps] Finalizing markers...');
    const markers = enrichedShopRows.map((shop: any) => {
      const business = businessById.get(shop.business_id);
      const owner = business ? ownerById.get(business.owner_id) : null;

      const shopHours = hoursByShop.get(shop.shop_id) || [];
      const manualStatus = String(shop.manual_status || 'open').toLowerCase();
      const hoursOpen = computeShopIsOpen(shopHours);
      const isOpen = (hoursOpen || manualStatus === 'open') && manualStatus !== 'closed';
      // Early booking stays open when closed/outside hours; only Busy pauses it.
      const acceptingBookings = manualStatus !== 'busy';

      return {
        marker_type: 'approved_shop',
        shop_id: shop.shop_id,
        shop_name: shop.shop_name,
        shop_address: sanitizePublicAddress(shop.shop_address) || shop.shop_address,
        latitude: shop.latitude,
        longitude: shop.longitude,
        contact_number: shop.contact_number,
        owner_name: owner?.full_name || null,
        queue_count: countMap.get(shop.shop_id) || 0,
        queue_capacity: getShopQueueCapacity(shop),
        washing_bays: Math.max(1, Number(shop.washing_bays || 1)),
        shop_photo_url: shop.shop_photo_url || null,
        photo_urls: shopPhotoUrlsById.get(shop.shop_id) ?? [],
        avg_rating: ratingMap.get(shop.shop_id)?.avg || 'New',
        review_count: ratingMap.get(shop.shop_id)?.count || 0,
        updated_at: shop.updated_at,
        created_at: shop.created_at || shop.updated_at,
        is_open: isOpen,
        manual_status: ['open', 'busy', 'closed'].includes(manualStatus) ? manualStatus : 'open',
        accepting_bookings: acceptingBookings,
        is_saved: savedShopIds.has(shop.shop_id),
        service_names: uniqueLabelsCaseInsensitive(serviceNamesByShop.get(shop.shop_id) ?? []),
        catered_vehicles: resolveCateredVehicles(
          shop,
          serviceNamesByShop.get(shop.shop_id) ?? [],
        ),
      };
    });

    const listed = markers.filter((m) => !isPlaceholderPublicShop(m));
    const publicMarkers = preferCompleteNearbyShops(listed);

    res.json({
      success: true,
      markers: publicMarkers,
    });
  } catch (error: any) {
    console.error('User map shop fetch error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch map shops' });
  }
});

/**
 * GET /api/maps/layers
 * Returns add-on map markers (pee stations, pisonet, etc.)
 */
router.get('/layers', async (_req: Request, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('add_on_map_layers')
      .select('*')
      .eq('is_active', true);

    if (error) throw error;

    let enriched = data || [];
    try {
      enriched = await enrichLayersWithGallery(data || []);
    } catch (galleryErr) {
      console.warn('Map layers gallery enrich failed, using cover photos only:', galleryErr);
    }

    const markers = enriched.map((row: any) => ({
      marker_type: row.layer_type,
      id: row.layer_id,
      name: row.name,
      address: sanitizePublicAddress(row.address),
      latitude: row.latitude,
      longitude: row.longitude,
      operating_hours: row.operating_hours ?? null,
      notes: row.notes,
      photo_url: row.photo_url ?? null,
      photo_urls: row.photo_urls ?? [],
    }));

    res.json({
      success: true,
      markers,
    });
  } catch (error: any) {
    console.error('Fetch map layers error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch map layers' });
  }
});

/**
 * GET /api/maps/shops/:shop_id/services
 * Returns public services list for a shop.
 */
router.get('/shops/:shop_id/services', async (req: Request, res: Response) => {
  try {
    const shop_id = String(req.params.shop_id);
    if (!(await isShopVisibleToPublic(shop_id))) {
      return res.status(404).json({ error: 'Shop not found or unavailable' });
    }
    const [servicesRes, shopRes] = await Promise.all([
      supabase
        .from('services')
        .select('*')
        .eq('shop_id', shop_id)
        .eq('is_active', true),
      supabase
        .from('shop_profiles')
        .select('shop_name, rules_description, shop_description')
        .eq('shop_id', shop_id)
        .maybeSingle(),
    ]);

    if (servicesRes.error) throw servicesRes.error;

    const rawServices = servicesRes.data || [];
    const parsedServices = rawServices.map(parseServiceCatalog);
    const cateredVehicles = resolveCateredVehicles(
      shopRes.data ?? {},
      parsedServices.map((s: any) => s.service_name),
    );

    res.json({
      success: true,
      services: parsedServices,
      catered_vehicles: cateredVehicles,
    });
  } catch (error: any) {
    console.error('Fetch shop services error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch services' });
  }
});

/**
 * GET /api/maps/shops/:shop_id/hours
 * Returns the weekly operating hours for a shop.
 */
router.get('/shops/:shop_id/hours', async (req: Request, res: Response) => {
  try {
    const shop_id = String(req.params.shop_id);
    if (!(await isShopVisibleToPublic(shop_id))) {
      return res.status(404).json({ error: 'Shop not found or unavailable' });
    }
    const { data, error } = await supabase
      .from('operating_hours')
      .select('*')
      .eq('shop_id', shop_id)
      .order('day_of_week', { ascending: true });

    if (error) throw error;

    res.json({
      success: true,
      hours: data || [],
    });
  } catch (error: any) {
    console.error('Fetch shop hours error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch operating hours' });
  }
});

async function shopExistsOnMap(shopId: string): Promise<boolean> {
  return isShopVisibleToPublic(shopId);
}

type OsrmRouteRow = {
  distance?: number;
  duration?: number;
  geometry?: { coordinates?: Array<[number, number]> };
};

function parseLngLatPair(raw: string): [number, number] | null {
  const parts = raw.split(',').map((s) => Number(s.trim()));
  if (parts.length !== 2 || !parts.every((n) => Number.isFinite(n))) return null;
  const [lng, lat] = parts;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lng, lat];
}

async function fetchOsrmUrl(url: string): Promise<OsrmRouteRow[]> {
  const osrmRes = await fetch(url, {
    headers: { 'User-Agent': 'WashQueue/1.0 (capstone-backend)' },
  });
  if (!osrmRes.ok) return [];
  const data = (await osrmRes.json()) as { routes?: OsrmRouteRow[] };
  return (data.routes ?? []).filter((r) => r.geometry?.coordinates?.length);
}

function haversineMeters(a: [number, number], b: [number, number]): number {
  const earth = 6371000;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLng = ((b[0] - a[0]) * Math.PI) / 180;
  const lat1 = (a[1] * Math.PI) / 180;
  const lat2 = (b[1] * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(h)));
}

function osrmDrivingUrl(points: Array<[number, number]>, alternatives: number): string {
  const path = points.map((point) => `${point[0]},${point[1]}`).join(';');
  const alt = alternatives > 0 ? `&alternatives=${alternatives}` : '';
  return (
    `https://router.project-osrm.org/route/v1/driving/${path}` +
    `?overview=full&geometries=geojson&continue_straight=false${alt}`
  );
}

/** True when a real share of the candidate leaves every route already kept. */
function isDistinctRoute(candidate: OsrmRouteRow, existing: OsrmRouteRow[]): boolean {
  const coords = candidate.geometry?.coordinates ?? [];
  if (coords.length < 2) return false;
  if (!existing.length) return true;

  const samples = 10;
  let farSamples = 0;
  for (let i = 0; i < samples; i++) {
    const t = 0.15 + (0.7 * i) / (samples - 1);
    const point = coords[Math.min(coords.length - 1, Math.floor(t * (coords.length - 1)))];
    let nearest = Number.POSITIVE_INFINITY;
    for (const other of existing) {
      const otherCoords = other.geometry?.coordinates ?? [];
      if (otherCoords.length < 2) continue;
      const step = Math.max(1, Math.floor(otherCoords.length / 40));
      for (let j = 0; j < otherCoords.length; j += step) {
        const distance = haversineMeters(point, otherCoords[j]);
        if (distance < nearest) nearest = distance;
      }
    }
    if (nearest > 200) farSamples += 1;
  }
  return farSamples / samples >= 0.3;
}

/** Keep only natural OSRM alternatives that are geographically distinct. Never invent detours. */
async function fetchOsrmRoutes(
  from: [number, number],
  to: [number, number],
  alternatives: number
): Promise<OsrmRouteRow[]> {
  const maxRoutes = Math.min(Math.max(alternatives, 1), 3);
  const collected: OsrmRouteRow[] = [];

  for (const route of await fetchOsrmUrl(osrmDrivingUrl([from, to], maxRoutes))) {
    if (collected.length >= maxRoutes) break;
    if (!isDistinctRoute(route, collected)) continue;
    collected.push(route);
  }

  if (!collected.length) {
    throw new Error('No route found');
  }

  collected.sort((a, b) => (a.duration ?? Infinity) - (b.duration ?? Infinity));
  return collected.slice(0, maxRoutes);
}

function mapOsrmRoutes(routes: OsrmRouteRow[]) {
  let recommendedIndex = 0;
  let bestDuration = Number.POSITIVE_INFINITY;
  const mapped = routes.map((route, index) => {
    const duration = route.duration ?? Number.POSITIVE_INFINITY;
    if (duration < bestDuration) {
      bestDuration = duration;
      recommendedIndex = index;
    }
    return {
      index,
      coordinates: route.geometry!.coordinates!,
      distance: route.distance ?? 0,
      duration: route.duration ?? 0,
    };
  });
  return { routes: mapped, recommended_index: recommendedIndex };
}

/**
 * GET /api/maps/shops/:shop_id/photos
 * Gallery for map carousel: owner primary photo + owner-uploaded gallery images.
 */
router.get('/shops/:shop_id/photos', async (req: Request, res: Response) => {
  try {
    const shopId = String(req.params.shop_id);

    const { data: shop, error: shopErr } = await supabase
      .from('shop_profiles')
      .select('shop_id, shop_photo_url')
      .eq('shop_id', shopId)
      .maybeSingle();

    if (shopErr) throw shopErr;
    if (!shop) return res.status(404).json({ error: 'Shop not found' });

    const { data: gallery, error: galErr } = await supabase
      .from('shop_gallery_photos')
      .select('photo_id, photo_url, created_at, customer_id')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false });

    if (galErr) {
      if (isShopGalleryTableMissing(galErr)) {
        console.warn('[Maps] shop_gallery_photos table missing; returning cover photo only');
      } else {
        throw galErr;
      }
    }

    const urls: string[] = [];
    const seen = new Set<string>();

    const addUrl = (url: string | null | undefined) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      urls.push(url);
    };

    addUrl(shop.shop_photo_url);
    for (const row of gallery || []) {
      addUrl(row.photo_url);
    }

    res.json({
      success: true,
      photos: urls.map((url, index) => ({
        photo_id: index === 0 && shop.shop_photo_url === url ? 'primary' : null,
        photo_url: url,
      })),
      gallery_count: (gallery || []).length,
    });
  } catch (error: any) {
    console.error('Fetch shop photos error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch shop photos' });
  }
});

/**
 * GET /api/maps/routes?from=lng,lat&to=lng,lat&alternatives=3
 * Returns up to 3 natural OSRM alternatives that are geographically distinct.
 * Does not invent detours. recommended_index is the fastest route.
 */
router.get('/routes', async (req: Request, res: Response) => {
  try {
    const from = parseLngLatPair(String(req.query.from ?? ''));
    const to = parseLngLatPair(String(req.query.to ?? ''));
    if (!from || !to) {
      return res.status(400).json({ error: 'from and to are required as lng,lat' });
    }

    const altRaw = Number(req.query.alternatives ?? 3);
    const alternatives = Number.isFinite(altRaw) ? altRaw : 3;

    const osrmRoutes = await fetchOsrmRoutes(from, to, alternatives);
    const { routes, recommended_index } = mapOsrmRoutes(osrmRoutes);

    return res.json({
      success: true,
      routes,
      recommended_index,
      planned_for_you: routes.length === 1,
      suggestion:
        routes.length === 1
          ? 'Only one driving route is available. It is already the best option.'
          : null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch routes';
    const status = message.includes('unavailable') ? 502 : message.includes('No route') ? 404 : 500;
    console.error('Maps routes proxy error:', error);
    return res.status(status).json({
      error: message,
      routes: [],
      suggestion:
        status === 404
          ? 'No mapped driving route between these points. Try Google Maps or another nearby shop.'
          : undefined,
    });
  }
});

/**
 * GET /api/maps/route?from=lng,lat&to=lng,lat
 * Server-side OSRM proxy — browsers cannot call router.project-osrm.org (CORS).
 */
router.get('/route', async (req: Request, res: Response) => {
  try {
    const from = parseLngLatPair(String(req.query.from ?? ''));
    const to = parseLngLatPair(String(req.query.to ?? ''));
    if (!from || !to) {
      return res.status(400).json({ error: 'from and to are required as lng,lat' });
    }

    const osrmRoutes = await fetchOsrmRoutes(from, to, 1);
    const route = osrmRoutes[0];
    const coordinates = route.geometry?.coordinates;
    if (!coordinates?.length) {
      return res.status(404).json({ error: 'No route found' });
    }

    return res.json({
      success: true,
      coordinates,
      distance: route.distance ?? 0,
      duration: route.duration ?? 0,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch route';
    console.error('Maps route proxy error:', error);
    return res.status(500).json({ error: message });
  }
});

export default router;


