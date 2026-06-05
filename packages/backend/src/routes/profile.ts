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

export default router;
