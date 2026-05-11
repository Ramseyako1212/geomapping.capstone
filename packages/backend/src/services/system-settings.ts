import { supabase } from '../config/supabase';

export interface MaintenanceStatus {
  enabled: boolean;
  message: string;
}

const MAINTENANCE_KEY = 'maintenance_mode';

function parseMaintenanceValue(raw: unknown): MaintenanceStatus {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return { enabled: false, message: '' };
    }
  }
  if (!v || typeof v !== 'object') {
    return { enabled: false, message: '' };
  }
  const o = v as Record<string, unknown>;
  const enabledRaw = o.enabled ?? o.Enabled;
  const messageRaw = o.message ?? o.Message ?? '';
  const enabled =
    enabledRaw === true ||
    enabledRaw === 'true' ||
    enabledRaw === 1 ||
    enabledRaw === '1';
  const message = typeof messageRaw === 'string' ? messageRaw : String(messageRaw ?? '');
  return { enabled, message };
}

export class SystemSettingsService {
  private static cache: { [key: string]: { value: MaintenanceStatus; expiry: number } } = {};
  private static CACHE_TTL = 2000;

  static async getMaintenanceStatus(): Promise<MaintenanceStatus> {
    const cacheKey = MAINTENANCE_KEY;
    const now = Date.now();

    if (this.cache[cacheKey] && this.cache[cacheKey].expiry > now) {
      return this.cache[cacheKey].value;
    }

    try {
      const { data, error } = await supabase
        .from('system_settings')
        .select('value')
        .eq('key', MAINTENANCE_KEY)
        .maybeSingle();

      if (error) {
        console.error('❌ [SystemSettingsService] Query error:', error);
        throw error;
      }

      if (!data) {
        console.log('📡 [SystemSettingsService] No maintenance row — seeding default OFF');
        const defaultStatus: MaintenanceStatus = {
          enabled: false,
          message: 'System is currently undergoing maintenance. Please try again later.',
        };
        const { error: seedErr } = await supabase.from('system_settings').upsert(
          { key: MAINTENANCE_KEY, value: defaultStatus },
          { onConflict: 'key' }
        );
        if (seedErr) {
          console.error('❌ [SystemSettingsService] Failed to seed maintenance row:', seedErr);
          return { enabled: false, message: '' };
        }
        const { data: seeded, error: readAgainErr } = await supabase
          .from('system_settings')
          .select('value')
          .eq('key', MAINTENANCE_KEY)
          .maybeSingle();
        if (readAgainErr || !seeded) {
          this.cache[cacheKey] = { value: defaultStatus, expiry: now + this.CACHE_TTL };
          return defaultStatus;
        }
        const status = parseMaintenanceValue(seeded.value);
        this.cache[cacheKey] = { value: status, expiry: now + this.CACHE_TTL };
        return status;
      }

      const status = parseMaintenanceValue(data.value);
      this.cache[cacheKey] = {
        value: status,
        expiry: now + this.CACHE_TTL,
      };

      return status;
    } catch (err) {
      console.error('❌ [SystemSettingsService] CRITICAL FETCH ERROR:', err);
      return { enabled: false, message: 'System error: Maintenance status unreachable.' };
    }
  }

  static async updateMaintenanceStatus(status: MaintenanceStatus): Promise<boolean> {
    try {
      const payload = {
        key: MAINTENANCE_KEY,
        value: { enabled: !!status.enabled, message: status.message || '' },
      };

      const { data: existing, error: readErr } = await supabase
        .from('system_settings')
        .select('key')
        .eq('key', MAINTENANCE_KEY)
        .maybeSingle();

      if (readErr) {
        console.error('⚠️ Read before write failed:', readErr.message);
        throw readErr;
      }

      if (existing) {
        const { error: updErr } = await supabase
          .from('system_settings')
          .update({ value: payload.value })
          .eq('key', MAINTENANCE_KEY);
        if (updErr) {
          console.error('⚠️ Update failed:', updErr.message);
          throw updErr;
        }
      } else {
        const { error: insErr } = await supabase.from('system_settings').insert(payload);
        if (insErr) {
          console.error('⚠️ Insert failed:', insErr.message);
          throw insErr;
        }
      }

      this.cache = {};
      console.log('✅ [SystemSettingsService] Maintenance persisted:', JSON.stringify(payload.value));
      return true;
    } catch (err) {
      console.error('❌ [SystemSettingsService] FATAL SYNC ERROR:', err);
      return false;
    }
  }
}
