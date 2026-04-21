import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

/**
 * POST /api/customers/profile
 * Create or update customer profile
 * Requires: auth token
 * Body: { user_id, full_name, phone }
 */
router.post('/profile', authMiddleware, async (req: Request, res: Response) => {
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

export default router;
