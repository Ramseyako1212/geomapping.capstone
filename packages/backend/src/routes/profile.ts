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

    const { error } = await supabase
      .from('customer_profile')
      .update({
        current_latitude: latitude,
        current_longitude: longitude,
        location_updated_at: new Date().toISOString(),
      })
      .eq('user_id', user_id);

    if (error) throw error;

    res.json({ success: true, message: 'Location updated' });
  } catch (error: any) {
    console.error('Update location error:', error);
    res.status(500).json({ error: error.message || 'Failed to update location' });
  }
});

export default router;
