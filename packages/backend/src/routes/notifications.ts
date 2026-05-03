import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

// ── GET /api/notifications ────────────────────────────────────────────────
// Get current user's notifications
// ───────────────────────────────────────────────────────────────────────────
router.get('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', req.user!.user_id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw error;
    res.json({ notifications: data });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── PATCH /api/notifications/:id/read ─────────────────────────────────────
// Mark a notification as read
// ───────────────────────────────────────────────────────────────────────────
router.patch('/:notification_id/read', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('notification_id', req.params.notification_id)
      .eq('user_id', req.user!.user_id);

    if (error) throw error;
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── PATCH /api/notifications/read-all ─────────────────────────────────────
// Mark all as read
// ───────────────────────────────────────────────────────────────────────────
router.patch('/read-all', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', req.user!.user_id)
      .eq('is_read', false);

    if (error) throw error;
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * Helper to send notification from other routes
 */
export async function createNotification(user_id: string, title: string, body: string, type: 'appointment' | 'queue' | 'announcement' | 'system' | 'loyalty') {
  try {
    await supabase.from('notifications').insert({
      user_id,
      title,
      body,
      type
    });
  } catch (error) {
    console.error('Failed to create notification:', error);
  }
}

export default router;
