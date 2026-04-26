import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';

const router = Router();

/**
 * GET /api/maps/shops
 * Public/user-facing map endpoint: returns only approved live shops with queue load.
 */
router.get('/shops', async (_req: Request, res: Response) => {
  try {
    // Step 1: Fetch all approved business records to get the set of approved business_ids
    const { data: approvedRecords, error: approvedError } = await supabase
      .from('approved_business_records')
      .select('business_id, owner_id');

    if (approvedError) {
      throw approvedError;
    }

    const approvedBusinessIds = (approvedRecords || []).map((row: any) => row.business_id);

    // If there are no approved businesses at all, return empty markers
    if (approvedBusinessIds.length === 0) {
      return res.json({ success: true, markers: [] });
    }

    // Step 2: Fetch ONLY shops that belong to an approved business
    const { data: shopRows, error: shopError } = await supabase
      .from('shop_profiles')
      .select('shop_id, business_id, shop_name, shop_address, latitude, longitude, contact_number, queue_capacity, updated_at')
      .in('business_id', approvedBusinessIds)
      .not('latitude', 'is', null)       // Skip shops with missing coordinates
      .not('longitude', 'is', null)
      .order('updated_at', { ascending: false });

    if (shopError) {
      throw shopError;
    }

    // Step 3: Fetch active queue counts for each shop
    const shopIds = (shopRows || []).map((s: any) => s.shop_id);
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

    const markers = (shopRows || []).map((shop: any) => {
      const business = businessById.get(shop.business_id);
      const owner = business ? ownerById.get(business.owner_id) : null;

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
        updated_at: shop.updated_at,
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

export default router;


