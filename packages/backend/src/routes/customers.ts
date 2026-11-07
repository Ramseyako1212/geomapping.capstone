import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware, roleMiddleware } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { CustomerProfileSchema } from '../validators/schemas';

const router = Router();

router.use(authMiddleware, roleMiddleware(['customer']));

/**
 * POST /api/customers/profile
 * Create or update customer profile
 * Requires: auth token
 * Body: { user_id, full_name, phone }
 */
router.post('/profile', validateRequest(CustomerProfileSchema), async (req: Request, res: Response) => {
  try {
    const { full_name, phone } = req.body;
    const user_id = req.user?.user_id;

    if (!user_id) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (!full_name) {
      return res.status(400).json({ error: 'Full name is required' });
    }

    // Check if profile exists
    const { data: existingProfile } = await supabase
      .from('customer_profile')
      .select('*')
      .eq('user_id', user_id)
      .maybeSingle();

    let result;
    if (existingProfile) {
      // Update
      result = await supabase
        .from('customer_profile')
        .update({
          full_name,
          contact_number: phone,
        })
        .eq('user_id', user_id)
        .select()
        .single();
    } else {
      // Create
      result = await supabase
        .from('customer_profile')
        .insert([
          {
            user_id,
            full_name,
            contact_number: phone,
          },
        ])
        .select()
        .single();
    }

    if (result.error) {
      console.error('Supabase error:', result.error);
      throw result.error;
    }

    res.status(existingProfile ? 200 : 201).json(result.data);
  } catch (error: any) {
    console.error('Profile creation error:', error);
    res.status(400).json({ message: error.message || 'Profile creation failed' });
  }
});

/**
 * GET /api/customers/history
 * Fetch service history for the authenticated customer
 */
router.get('/history', authMiddleware, async (req: Request, res: Response) => {
  try {
    const user_id = req.user?.user_id;

    const { data: profile } = await supabase
      .from('customer_profile')
      .select('customer_id')
      .eq('user_id', user_id)
      .single();

    if (!profile) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    // Narrow columns + hard limit — Benefits tab was waiting on a full-table join.
    const { data: history, error } = await supabase
      .from('service_records')
      .select(`
        service_record_id,
        shop_id,
        service_id,
        final_status,
        final_amount_paid,
        discount_amount,
        points_redeemed,
        points_granted,
        original_price,
        service_end_time,
        shop_profiles ( shop_name ),
        services ( service_name )
      `)
      .eq('customer_id', profile.customer_id)
      .order('service_end_time', { ascending: false })
      .limit(20);

    if (error) throw error;

    res.json({ history: history ?? [] });
  } catch (error: any) {
    console.error('Fetch history error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch history' });
  }
});

/**
 * POST /api/customers/saved-shops/:shop_id
 * Toggle saving a shop
 */
router.post('/saved-shops/:shop_id', async (req: Request, res: Response) => {
  try {
    const user_id = req.user?.user_id;
    const { shop_id } = req.params;

    if (!user_id || !shop_id) return res.status(400).json({ error: 'Missing data' });

    // Check if already saved
    const { data: existing } = await supabase
      .from('saved_shops')
      .select('*')
      .eq('user_id', user_id)
      .eq('shop_id', shop_id)
      .maybeSingle();

    if (existing) {
      // Remove it (unsave)
      await supabase
        .from('saved_shops')
        .delete()
        .eq('user_id', user_id)
        .eq('shop_id', shop_id);
      
      return res.json({ success: true, saved: false });
    } else {
      // Add it (save)
      await supabase
        .from('saved_shops')
        .insert({ user_id, shop_id });
      
      return res.json({ success: true, saved: true });
    }
  } catch (error: any) {
    console.error('Toggle save shop error:', error);
    res.status(500).json({ error: error.message || 'Failed to toggle save shop' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// CUSTOMER VEHICLE MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════

export interface SavedVehicleRecord {
  id: string;
  nickname?: string;
  plate_number: string;
  vehicle_type: string;
  vehicle_size: string; // Small | Medium | Big
  vehicle_model: string;
  vehicle_color: string;
  created_at?: string;
  updated_at?: string;
}

export function parseCustomerVehicles(raw: string | null | undefined): { text: string; vehicles: SavedVehicleRecord[] } {
  if (!raw) return { text: '', vehicles: [] };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const vehicles = Array.isArray(parsed.vehicles) ? parsed.vehicles : [];
      const text = typeof parsed.text === 'string' ? parsed.text : (typeof parsed.address === 'string' ? parsed.address : '');
      return { text, vehicles };
    }
  } catch (_) {
    // raw plain address string
  }
  return { text: String(raw), vehicles: [] };
}

export function serializeCustomerVehicles(text: string, vehicles: SavedVehicleRecord[]): string {
  return JSON.stringify({ text, vehicles });
}

/**
 * GET /api/customers/vehicles
 * Get saved vehicles for the authenticated customer
 */
router.get('/vehicles', async (req: Request, res: Response) => {
  try {
    const user_id = req.user?.user_id;
    if (!user_id) return res.status(401).json({ error: 'Unauthorized' });

    const { data: profile } = await supabase
      .from('customer_profile')
      .select('customer_id, address')
      .eq('user_id', user_id)
      .maybeSingle();

    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const { vehicles } = parseCustomerVehicles(profile.address);
    res.json({ success: true, vehicles });
  } catch (error: any) {
    console.error('[Vehicles] Get error:', error);
    res.status(500).json({ error: error.message || 'Failed to get saved vehicles' });
  }
});

/**
 * POST /api/customers/vehicles
 * Save or update a customer vehicle
 */
router.post('/vehicles', async (req: Request, res: Response) => {
  try {
    const user_id = req.user?.user_id;
    if (!user_id) return res.status(401).json({ error: 'Unauthorized' });

    let { data: profile } = await supabase
      .from('customer_profile')
      .select('customer_id, address')
      .eq('user_id', user_id)
      .maybeSingle();

    if (!profile) {
      const { data: createdProf, error: createErr } = await supabase
        .from('customer_profile')
        .insert([{ user_id, full_name: req.user?.email?.split('@')[0] || 'Customer', address: '' }])
        .select('customer_id, address')
        .maybeSingle();

      if (createErr || !createdProf) {
        console.error('[Vehicles] Auto-create customer profile error:', createErr);
        return res.status(404).json({ error: 'Customer profile not found' });
      }
      profile = createdProf;
    }

    const { id, nickname, vehicle_name, plate_number, vehicle_type, vehicle_size, vehicle_model, vehicle_color } = req.body;

    if (!plate_number || typeof plate_number !== 'string' || plate_number.trim().length < 2) {
      return res.status(400).json({ error: 'Valid plate number is required' });
    }

    const cleanPlate = plate_number.trim().toUpperCase().replace(/\s+/g, ' ');
    const finalType = (vehicle_type && typeof vehicle_type === 'string' && vehicle_type.trim().length >= 2)
      ? vehicle_type.trim()
      : 'Sedan';
    const finalModel = (vehicle_model && typeof vehicle_model === 'string' && vehicle_model.trim().length >= 1)
      ? vehicle_model.trim()
      : finalType;
    const finalColor = (vehicle_color && typeof vehicle_color === 'string' && vehicle_color.trim().length >= 1)
      ? vehicle_color.trim()
      : 'Standard';

    const normalizedSize = String(vehicle_size || 'Medium').toLowerCase();
    const finalSize = normalizedSize === 'small' ? 'Small' : normalizedSize === 'big' ? 'Big' : 'Medium';

    const { text, vehicles } = parseCustomerVehicles(profile.address);
    const existingIndex = vehicles.findIndex((v) => 
      (id && v.id === id) || v.plate_number.toUpperCase() === cleanPlate
    );

    const nowIso = new Date().toISOString();
    const vehicleRecord: SavedVehicleRecord = {
      id: id || vehicles[existingIndex]?.id || `veh_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      nickname: (nickname || vehicle_name || '').trim(),
      plate_number: cleanPlate,
      vehicle_type: finalType,
      vehicle_size: finalSize,
      vehicle_model: finalModel,
      vehicle_color: finalColor,
      created_at: vehicles[existingIndex]?.created_at || nowIso,
      updated_at: nowIso,
    };

    let updatedVehicles: SavedVehicleRecord[];
    if (existingIndex >= 0) {
      updatedVehicles = [...vehicles];
      updatedVehicles[existingIndex] = vehicleRecord;
    } else {
      updatedVehicles = [...vehicles, vehicleRecord];
    }

    const serialized = serializeCustomerVehicles(text, updatedVehicles);
    const { error: updateErr } = await supabase
      .from('customer_profile')
      .update({ address: serialized })
      .eq('customer_id', profile.customer_id);

    if (updateErr) throw updateErr;

    res.status(200).json({ success: true, vehicle: vehicleRecord, vehicles: updatedVehicles });
  } catch (error: any) {
    console.error('[Vehicles] Save error:', error);
    res.status(500).json({ error: error.message || 'Failed to save vehicle' });
  }
});

/**
 * DELETE /api/customers/vehicles/:identifier
 * Delete a saved vehicle by ID or plate number
 */
router.delete('/vehicles/:identifier', async (req: Request, res: Response) => {
  try {
    const user_id = req.user?.user_id;
    if (!user_id) return res.status(401).json({ error: 'Unauthorized' });

    const identifier = String(req.params.identifier || '');
    if (!identifier) return res.status(400).json({ error: 'Missing vehicle identifier' });

    const { data: profile } = await supabase
      .from('customer_profile')
      .select('customer_id, address')
      .eq('user_id', user_id)
      .maybeSingle();

    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const { text, vehicles } = parseCustomerVehicles(profile.address);
    const cleanId = decodeURIComponent(identifier).trim().toUpperCase();
    const filtered = vehicles.filter(
      (v) => v.id !== identifier && v.plate_number.toUpperCase() !== cleanId
    );

    const serialized = serializeCustomerVehicles(text, filtered);
    const { error: updateErr } = await supabase
      .from('customer_profile')
      .update({ address: serialized })
      .eq('customer_id', profile.customer_id);

    if (updateErr) throw updateErr;

    res.json({ success: true, vehicles: filtered });
  } catch (error: any) {
    console.error('[Vehicles] Delete error:', error);
    res.status(500).json({ error: error.message || 'Failed to delete vehicle' });
  }
});

export default router;
