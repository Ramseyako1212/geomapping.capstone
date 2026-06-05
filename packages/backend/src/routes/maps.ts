import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { enrichLayersWithGallery } from '../utils/infrastructure-gallery';
import { enrichShopsWithGallery, isShopGalleryTableMissing } from '../utils/shop-gallery';
import { computeShopIsOpen } from '../utils/shop-hours';
import { getActiveOwnerProfileIds, isShopVisibleToPublic } from '../utils/shop-visibility';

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
      .select('shop_id, business_id, shop_name, shop_address, latitude, longitude, contact_number, queue_capacity, shop_photo_url, updated_at, created_at')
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
      { data: savedData }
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
        : Promise.resolve({ data: [], error: null })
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

    // Process Step 5: Rating map
    const ratingMap = new Map<string, string>();
    if (ratingsData && ratingsData.length > 0) {
      const counts: Record<string, Record<string, number>> = {};
      ratingsData.forEach((r: any) => {
        if (!r.emoji_rating) return;
        if (!counts[r.shop_id]) counts[r.shop_id] = {};
        counts[r.shop_id][r.emoji_rating] = (counts[r.shop_id][r.emoji_rating] || 0) + 1;
      });
      Object.entries(counts).forEach(([shopId, emojiCounts]) => {
        const sorted = Object.entries(emojiCounts).sort((a, b) => b[1] - a[1]);
        if (sorted.length > 0) ratingMap.set(shopId, sorted[0][0]);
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

    console.log('🛠️ [Maps] Finalizing markers...');
    const markers = enrichedShopRows.map((shop: any) => {
      const business = businessById.get(shop.business_id);
      const owner = business ? ownerById.get(business.owner_id) : null;

      const shopHours = hoursByShop.get(shop.shop_id) || [];
      const isOpen = computeShopIsOpen(shopHours);

      return {
        marker_type: 'approved_shop',
        shop_id: shop.shop_id,
        shop_name: shop.shop_name,
        shop_address: shop.shop_address,
        latitude: shop.latitude,
        longitude: shop.longitude,
        contact_number: shop.contact_number,
        owner_name: owner?.full_name || null,
        queue_count: countMap.get(shop.shop_id) || 0,
        queue_capacity: shop.queue_capacity || 0,
        shop_photo_url: shop.shop_photo_url || null,
        photo_urls: shopPhotoUrlsById.get(shop.shop_id) ?? [],
        avg_rating: ratingMap.get(shop.shop_id) || 'Good',
        updated_at: shop.updated_at,
        created_at: shop.created_at || shop.updated_at,
        is_open: isOpen,
        is_saved: savedShopIds.has(shop.shop_id)
      };
    });

    res.json({
      success: true,
      markers,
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
      address: row.address,
      latitude: row.latitude,
      longitude: row.longitude,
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
    const { data, error } = await supabase
      .from('services')
      .select('*')
      .eq('shop_id', shop_id)
      .eq('is_active', true);

    if (error) throw error;

    res.json({
      success: true,
      services: data || [],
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
 * GET /api/maps/route?from=lng,lat&to=lng,lat
 * Server-side OSRM proxy — browsers cannot call router.project-osrm.org (CORS).
 */
router.get('/route', async (req: Request, res: Response) => {
  try {
    const fromRaw = String(req.query.from ?? '');
    const toRaw = String(req.query.to ?? '');
    const parsePair = (raw: string): [number, number] | null => {
      const parts = raw.split(',').map((s) => Number(s.trim()));
      if (parts.length !== 2 || !parts.every((n) => Number.isFinite(n))) return null;
      const [lng, lat] = parts;
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
      return [lng, lat];
    };
    const from = parsePair(fromRaw);
    const to = parsePair(toRaw);
    if (!from || !to) {
      return res.status(400).json({ error: 'from and to are required as lng,lat' });
    }

    const osrmUrl =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson`;

    const osrmRes = await fetch(osrmUrl, {
      headers: { 'User-Agent': 'WashQueue/1.0 (capstone-backend)' },
    });
    if (!osrmRes.ok) {
      return res.status(502).json({ error: 'Routing service unavailable' });
    }

    const data = (await osrmRes.json()) as {
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };

    const route = data.routes?.[0];
    const coordinates = route?.geometry?.coordinates;
    if (!route || !coordinates?.length) {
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


