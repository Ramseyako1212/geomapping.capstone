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

export class AuditService {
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
   * Helper for Critical Security Events
   */
  static async logSecurityEvent(userId: string, action: string, details: any, severity: 'warning' | 'critical') {
    return this.log({
      action_type: action,
      actor_id: userId,
      actor_role: 'system',
      details,
      severity
    });
  }
}
