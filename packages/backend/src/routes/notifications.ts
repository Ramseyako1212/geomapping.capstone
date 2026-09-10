import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

// ── GET /api/notifications ────────────────────────────────────────────────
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

// ── PATCH /api/notifications/read-all  (MUST be before /:notification_id/read)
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

// ── PATCH /api/notifications/:notification_id/read ─────────────────────────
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

/**
 * Helper to send notification from other routes.
 * Skips duplicate (same user, title, body) within a short window to avoid spam from double-taps / retries.
 */
export async function createNotification(
  user_id: string,
  title: string,
  body: string,
  type: 'appointment' | 'queue' | 'announcement' | 'system' | 'loyalty'
) {
  try {
    const since = new Date(Date.now() - 120_000).toISOString();
    const { data: existing } = await supabase
      .from('notifications')
      .select('notification_id')
      .eq('user_id', user_id)
      .eq('title', title)
      .eq('body', body)
      .gte('created_at', since)
      .limit(1);

    if (existing && existing.length > 0) {
      return;
    }

    const { error } = await supabase.from('notifications').insert({
      user_id,
      title,
      body,
      type,
    });

    if (error) {
      console.error('[createNotification] insert failed:', error.message, { user_id, title, type });
    }
  } catch (error: any) {
    console.error('[createNotification] exception:', error?.message || error, { user_id, title, type });
  }
}

/** Notify every active admin user (e.g. new shop registration pending review). */
export async function notifyAllAdmins(
  title: string,
  body: string,
  type: 'appointment' | 'queue' | 'announcement' | 'system' | 'loyalty' = 'system'
) {
  try {
    const { data: admins, error } = await supabase
      .from('users')
      .select('user_id, is_active')
      .eq('role', 'admin');

    if (error) {
      console.error('[notifyAllAdmins] lookup failed:', error.message);
      return;
    }

    const activeAdmins = (admins ?? []).filter((admin) => admin.is_active !== false);
    for (const admin of activeAdmins) {
      await createNotification(admin.user_id, title, body, type);
    }
  } catch (error: any) {
    console.error('[notifyAllAdmins] exception:', error?.message || error);
  }
}

export default router;
