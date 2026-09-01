import supabase from '../config/supabase';

export interface AuditLogEntry {
  action_type: string;
  actor_id: string;
  actor_role: 'admin' | 'owner' | 'customer' | 'system';
  target_id?: string;
  target_type?: string;
  details: any;
  ip_address?: string;
  severity: 'info' | 'warning' | 'critical';
}

export function toActorRole(role: unknown): AuditLogEntry['actor_role'] {
  if (role === 'admin' || role === 'owner' || role === 'customer' || role === 'system') {
    return role;
  }
  return 'customer';
}

/** In-memory debounce for noisy security logs (per API process). */
const securityLogDebounce = new Map<string, number>();
const ROLE_DENIED_DEBOUNCE_MS = 30_000;

export class AuditService {
  private static shouldSkipDebouncedSecurityLog(key: string, windowMs: number): boolean {
    const now = Date.now();
    const last = securityLogDebounce.get(key);
    if (last != null && now - last < windowMs) return true;
    securityLogDebounce.set(key, now);
    if (securityLogDebounce.size > 500) {
      for (const [k, t] of securityLogDebounce) {
        if (now - t > windowMs) securityLogDebounce.delete(k);
      }
    }
    return false;
  }

  /**
   * Records a professional audit log entry into the database.
   * This is used for system-wide activity monitoring.
   */
  static async log(entry: AuditLogEntry) {
    try {
      const { error } = await supabase
        .from('system_logs')
        .insert([{
          ...entry,
          created_at: new Date().toISOString()
        }]);

      if (error) {
        console.error('⚠️ [AuditService] Failed to persist log:', error.message);
        // Fallback to console so we don't lose the log entirely
        console.log('--- AUDIT LOG FALLBACK ---');
        console.log(JSON.stringify(entry, null, 2));
      }
    } catch (err) {
      console.error('❌ [AuditService] Fatal error:', err);
    }
  }

  /**
   * Helper for customer / owner operational activity (bookings, queue, shop, auth).
   */
  static async logActivity(
    actorId: string,
    actorRole: unknown,
    actionType: string,
    options: {
      targetId?: string;
      targetType?: string;
      details?: Record<string, unknown> | any;
      ip?: string;
      severity?: AuditLogEntry['severity'];
    } = {},
  ) {
    return this.log({
      action_type: actionType,
      actor_id: actorId,
      actor_role: toActorRole(actorRole),
      target_id: options.targetId,
      target_type: options.targetType,
      details: options.details ?? {},
      ip_address: options.ip,
      severity: options.severity ?? 'info',
    });
  }

  /**
   * Helper for Admin Actions
   */
  static async logAdminAction(adminId: string, action: string, targetId: string | undefined, details: any) {
    return this.log({
      action_type: action,
      actor_id: adminId,
      actor_role: 'admin',
      target_id: targetId,
      target_type: 'system_resource',
      details,
      severity: 'info'
    });
  }

  /**
   * Helper for security / access events. Pass actorRole when the actor is a real user
   * (e.g. role mismatch); omit for true system events (rate limits).
   */
  static async logSecurityEvent(
    userId: string,
    action: string,
    details: any,
    severity: 'warning' | 'critical',
    actorRole: AuditLogEntry['actor_role'] = 'system',
  ) {
    if (action === 'ROLE_ACCESS_DENIED') {
      const path = String(details?.path ?? details?.route ?? '');
      const required = Array.isArray(details?.required) ? details.required.join(',') : '';
      const actual = String(details?.actual ?? '');
      const debounceKey = `${userId}|${path}|${required}|${actual}`;
      if (this.shouldSkipDebouncedSecurityLog(debounceKey, ROLE_DENIED_DEBOUNCE_MS)) {
        return;
      }
    }

    return this.log({
      action_type: action,
      actor_id: userId,
      actor_role: actorRole,
      details,
      severity,
    });
  }
}
