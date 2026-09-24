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

export default router;
