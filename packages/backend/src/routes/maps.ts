import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware } from '../middleware/auth';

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

    const approvedBusinessIds = (approvedRecords || []).map((row: any) => row.business_id);
    console.log(`✅ [Maps] Found ${approvedBusinessIds.length} approved businesses`);

    // If there are no approved businesses at all, return empty markers
    if (approvedBusinessIds.length === 0) {
      return res.json({ success: true, markers: [] });
    }

    console.log('🔍 [Maps] Step 2: Fetching shop profiles...');
    // Step 2: Fetch ONLY shops that belong to an approved business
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

    // Step 3: Fetch active queue counts for each shop
    const shopIds = (shopRows || []).map((s: any) => s.shop_id);
    console.log(`🔍 [Maps] Step 3: Fetching queue counts for ${shopIds.length} shops...`);
    const { data: queueCounts, error: queueError } = await supabase
      .from('queue')
      .select('shop_id, queue_status')
      .in('shop_id', shopIds)
      .in('queue_status', ['waiting', 'called', 'in_service']);

    if (queueError) {
      throw queueError;
    }

    const countMap = new Map<string, number>();
    (queueCounts || []).forEach((q: any) => {
      countMap.set(q.shop_id, (countMap.get(q.shop_id) || 0) + 1);
    });

    console.log('🔍 [Maps] Step 4: Fetching owners...');
    // Step 4: Build owner lookup
    const ownerIds = Array.from(new Set((approvedRecords || []).map((row: any) => row.owner_id)));
    const { data: ownerRows, error: ownerError } = await supabase
      .from('owner_profile')
      .select('owner_id, full_name')
      .in('owner_id', ownerIds.length > 0 ? ownerIds : ['00000000-0000-0000-0000-000000000000']);

    if (ownerError) {
      throw ownerError;
    }

    const businessById = new Map((approvedRecords || []).map((row: any) => [row.business_id, row]));
    const ownerById = new Map((ownerRows || []).map((row: any) => [row.owner_id, row]));

    console.log('🔍 [Maps] Step 5: Fetching ratings...');
    // Step 5: Fetch average ratings (most frequent emoji)
    const { data: ratingsData } = await supabase
      .from('feedbacks')
      .select('shop_id, emoji_rating')
      .in('shop_id', shopIds);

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
        if (sorted.length > 0) {
          ratingMap.set(shopId, sorted[0][0]);
        }
      });
    }

    console.log('🔍 [Maps] Step 6: Fetching operating hours...');
    // Step 6: Fetch operating hours to calculate is_open status
    const { data: allHours } = await supabase
      .from('operating_hours')
      .select('*')
      .in('shop_id', shopIds);

    const hoursByShop = new Map<string, any[]>();
    (allHours || []).forEach(h => {
      const list = hoursByShop.get(h.shop_id) || [];
      list.push(h);
      hoursByShop.set(h.shop_id, list);
    });

    const now = new Date();
    const dayOfWeek = now.getDay(); // 0=Sun, 1=Mon...
    const currentTime = now.getHours() * 100 + now.getMinutes(); // e.g. 1430 for 2:30 PM

    console.log('🔍 [Maps] Step 7: Checking saved status...');
    // Step 7: Fetch saved shops if user is authenticated
    const savedShopIds = new Set<string>();
    if (authenticatedUserId) {
      const { data: savedData } = await supabase
        .from('saved_shops')
        .select('shop_id')
        .eq('user_id', authenticatedUserId);
      
      (savedData || []).forEach(s => savedShopIds.add(s.shop_id));
    }

    console.log('🛠️ [Maps] Finalizing markers...');
    const markers = (shopRows || []).map((shop: any) => {
      const business = businessById.get(shop.business_id);
      const owner = business ? ownerById.get(business.owner_id) : null;

      // Calculate is_open
      const shopHours = hoursByShop.get(shop.shop_id) || [];
      const todayHours = shopHours.find(h => h.day_of_week === dayOfWeek);
      
      let isOpen = false;
      if (todayHours && !todayHours.is_closed && todayHours.open_time && todayHours.close_time) {
        try {
          const [openH, openM] = todayHours.open_time.split(':').map(Number);
          const [closeH, closeM] = todayHours.close_time.split(':').map(Number);
          const openVal = openH * 100 + openM;
          const closeVal = closeH * 100 + closeM;
          isOpen = currentTime >= openVal && currentTime <= closeVal;
        } catch (e) {
          console.error(`Error parsing hours for shop ${shop.shop_id}:`, e);
          isOpen = false;
        }
      }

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

    const markers = (data || []).map((row: any) => ({
      marker_type: row.layer_type,
      id: row.layer_id,
      name: row.name,
      address: row.address,
      latitude: row.latitude,
      longitude: row.longitude,
      notes: row.notes,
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
    const { shop_id } = req.params;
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
    const { shop_id } = req.params;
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

export default router;


