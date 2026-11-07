import { Router, Request, Response } from 'express';
import supabase from '../config/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

export type NotificationTargetRole = 'customer' | 'owner' | 'admin' | 'all';

let hasTargetRoleCol: boolean | null = null;

/**
 * Probe once whether notifications table has target_role column in Postgres.
 */
export async function hasTargetRoleColumn(): Promise<boolean> {
  if (hasTargetRoleCol !== null) return hasTargetRoleCol;
  try {
    const { error } = await supabase.from('notifications').select('target_role').limit(1);
    hasTargetRoleCol = !error;
  } catch {
    hasTargetRoleCol = false;
  }
  return hasTargetRoleCol;
}

/**
 * Extracts any embedded role tag from the notification body.
 * E.g., "Your appointment is confirmed.\n<!--target_role:customer-->" -> { cleanBody: "Your appointment is confirmed.", role: "customer" }
 */
export function decodeRoleFromBody(body: string | null | undefined): {
  cleanBody: string;
  role: NotificationTargetRole | null;
} {
  if (!body) return { cleanBody: '', role: null };
  const match = body.match(/<!--target_role:(customer|owner|admin|all)-->/i);
  if (match && match[1]) {
    const role = match[1].toLowerCase() as NotificationTargetRole;
    const cleanBody = body.replace(/<!--target_role:(?:customer|owner|admin|all)-->/gi, '').trim();
    return { cleanBody, role };
  }
  return { cleanBody: body.trim(), role: null };
}

/**
 * Intelligent role inference fallback for historical rows where no tag was stored.
 */
export function inferRoleFromNotification(row: {
  title?: string | null;
  type?: string | null;
  body?: string | null;
}): NotificationTargetRole {
  const title = (row.title || '').trim().toLowerCase();
  const body = (row.body || '').trim().toLowerCase();

  // Admin titles
  if (
    title.includes('shop approval request') ||
    title.includes('new shop registered') ||
    title.includes('new user registered')
  ) {
    return 'admin';
  }

  // Owner titles
  if (
    title.includes('new booking received') ||
    title.includes('customer arrived') ||
    title.includes('customer rescheduled') ||
    title.includes('shop registration approved') ||
    title.includes('shop registration rejected') ||
    title.includes('shop registration updated') ||
    title.includes('shop status updated') ||
    body.includes('at your shop') ||
    body.includes('new booking for')
  ) {
    return 'owner';
  }

  // Customer titles
  if (
    title.includes('booking confirmed') ||
    title.includes('booking rescheduled') ||
    title.includes('checked in') ||
    title.includes('almost up next') ||
    title.includes('service started') ||
    title.includes('service complete') ||
    title.includes('queue entry closed') ||
    title.includes('queue entry removed') ||
    title.includes('missed appointment') ||
    title.includes('added to queue') ||
    title.includes('loyalty') ||
    title.includes('stamp') ||
    title.includes('milestone') ||
    title.includes('reward') ||
    title.includes('shop announcement')
  ) {
    return 'customer';
  }

  if (row.type === 'loyalty' || row.type === 'queue') {
    return 'customer';
  }

  return 'all';
}

/**
 * Resolves the target role of any notification row using column, body tag, or inference.
 */
export function resolveTargetRole(row: any): NotificationTargetRole {
  if (row.target_role && typeof row.target_role === 'string' && row.target_role.trim().length > 0) {
    const r = row.target_role.trim().toLowerCase();
    if (['customer', 'owner', 'admin', 'all'].includes(r)) {
      return r as NotificationTargetRole;
    }
  }

  const decoded = decodeRoleFromBody(row.body);
  if (decoded.role) {
    return decoded.role;
  }

  return inferRoleFromNotification(row);
}

// ── GET /api/notifications ────────────────────────────────────────────────
// Supports ?role=customer or ?role=owner (or JWT user role) to separate feeds for shared Gmail accounts
router.get('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const requestedRole = ((req.query.role as string)?.toLowerCase() || req.user!.role) as NotificationTargetRole;

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', req.user!.user_id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;

    const rows = data || [];
    const sanitized = rows.map((n: any) => {
      const targetRole = resolveTargetRole(n);
      const { cleanBody } = decodeRoleFromBody(n.body);
      return {
        ...n,
        body: cleanBody,
        target_role: targetRole,
      };
    });

    // Strictly filter by role so Owner & Customer notification feeds never cross
    const filtered = sanitized.filter((n: any) => {
      if (requestedRole === 'customer') {
        return n.target_role === 'customer' || n.target_role === 'all';
      }
      if (requestedRole === 'owner') {
        return n.target_role === 'owner' || n.target_role === 'all';
      }
      if (requestedRole === 'admin') {
        return n.target_role === 'admin' || n.target_role === 'all';
      }
      return true;
    });

    res.json({ notifications: filtered });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── PATCH /api/notifications/read-all  (MUST be before /:notification_id/read)
router.patch('/read-all', authMiddleware, async (req: Request, res: Response) => {
  try {
    const requestedRole = ((req.query.role as string)?.toLowerCase() ||
      (req.body?.role as string)?.toLowerCase() ||
      req.user!.role) as NotificationTargetRole;

    // Fetch unread notifications for this user
    const { data: unread, error: fetchErr } = await supabase
      .from('notifications')
      .select('notification_id, title, body, type, is_read')
      .eq('user_id', req.user!.user_id)
      .eq('is_read', false);

    if (fetchErr) throw fetchErr;

    // Only mark as read those notifications that belong to the active role
    const matchingIds = (unread || [])
      .filter((n: any) => {
        const target = resolveTargetRole(n);
        if (target === 'all') return true;
        return target === requestedRole;
      })
      .map((n: any) => n.notification_id);

    if (matchingIds.length > 0) {
      const { error: updateErr } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .in('notification_id', matchingIds);

      if (updateErr) throw updateErr;
    }

    res.json({ success: true, count: matchingIds.length });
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
 * Helper to create a notification.
 * Accepts target_role ('customer' | 'owner' | 'admin' | 'all') to guarantee isolation between roles.
 */
export async function createNotification(
  user_id: string,
  title: string,
  body: string,
  type: 'appointment' | 'queue' | 'announcement' | 'system' | 'loyalty',
  target_role: NotificationTargetRole = 'all'
) {
  try {
    const since = new Date(Date.now() - 120_000).toISOString();
    const { data: existing } = await supabase
      .from('notifications')
      .select('notification_id')
      .eq('user_id', user_id)
      .eq('title', title)
      .gte('created_at', since)
      .limit(1);

    if (existing && existing.length > 0) {
      return;
    }

    // Embed transparent metadata tag in body for dual-persistence resilience
    const bodyWithRole =
      target_role !== 'all' ? `${body}\n<!--target_role:${target_role}-->` : body;

    const payload: Record<string, unknown> = {
      user_id,
      title,
      body: bodyWithRole,
      type,
    };

    if (await hasTargetRoleColumn()) {
      payload.target_role = target_role;
    }

    const { error } = await supabase.from('notifications').insert(payload);

    if (error) {
      if (payload.target_role !== undefined) {
        // Fallback: table doesn't have target_role column yet; the embedded tag in body guarantees separation
        delete payload.target_role;
        hasTargetRoleCol = false;
        const { error: fallbackErr } = await supabase.from('notifications').insert(payload);
        if (fallbackErr) {
          console.error('[createNotification] insert fallback failed:', fallbackErr.message, {
            user_id,
            title,
            type,
          });
        }
      } else {
        console.error('[createNotification] insert failed:', error.message, { user_id, title, type });
      }
    }
  } catch (error: any) {
    console.error('[createNotification] exception:', error?.message || error, { user_id, title, type });
  }
}

/** Notify every active admin user. */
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
      await createNotification(admin.user_id, title, body, type, 'admin');
    }
  } catch (error: any) {
    console.error('[notifyAllAdmins] exception:', error?.message || error);
  }
}

export default router;
