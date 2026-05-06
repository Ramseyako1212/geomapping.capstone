
import { supabase } from '../config/supabase';

export interface MaintenanceStatus {
  enabled: boolean;
  message: string;
}

export class SystemSettingsService {
  private static cache: { [key: string]: { value: any, expiry: number } } = {};
  private static CACHE_TTL = 1000; // 1 second (reduced for debugging)

  static async getMaintenanceStatus(): Promise<MaintenanceStatus> {
    const cacheKey = 'maintenance_mode';
    const now = Date.now();

    if (this.cache[cacheKey] && this.cache[cacheKey].expiry > now) {
      console.log('📡 [SystemSettingsService] HIT cache:', JSON.stringify(this.cache[cacheKey].value));
      return this.cache[cacheKey].value;
    }

    try {
      console.log('📡 [SystemSettingsService] MISS cache, fetching from DB...');
      const { data, error } = await supabase
        .from('system_settings')
        .select('value')
        .eq('key', 'maintenance_mode')
        .single();

      if (error) {
        console.error('❌ [SystemSettingsService] Query error:', error);
        throw error;
      }

      console.log('📡 [SystemSettingsService] Raw DB data:', JSON.stringify(data));

      if (!data) {
        console.log('📡 [SystemSettingsService] No record found, using default OFF');
        return { enabled: false, message: '' };
      }

      const status = data.value as MaintenanceStatus;
      console.log('📡 [SystemSettingsService] Parsed status:', JSON.stringify(status));
      
      // Update cache
      this.cache[cacheKey] = {
        value: status,
        expiry: now + this.CACHE_TTL
      };

      return status;
    } catch (err) {
      console.error('❌ [SystemSettingsService] CRITICAL FETCH ERROR:', err);
      // Fallback to safe state (OFF)
      return { enabled: false, message: 'System error: Maintenance status unreachable.' };
    }
  }

  static async updateMaintenanceStatus(status: MaintenanceStatus): Promise<boolean> {
    try {
      console.log('💾 [SystemSettingsService] FORCING database sync...');
      
      // Use upsert to handle both insert and update in one call
      // We also try to detect if updated_at exists, but to be safe we'll just use what we know works
      const payload: any = { 
        key: 'maintenance_mode', 
        value: status 
      };

      // Try to include updated_at if we can, but don't fail if it doesn't exist
      // Actually, it's safer to just let the database handle it if there's a default, 
      // or just omit it if we are unsure about the schema.
      // Given the user's report, omitting it is the safest "fix" for now.
      
      const { error: upsertError } = await supabase
        .from('system_settings')
        .upsert(payload, { onConflict: 'key' });

      if (upsertError) {
        console.error('⚠️ Upsert failed:', upsertError.message);
        throw upsertError;
      }

      // Force clear cache immediately
      this.cache = {};
      console.log('✅ [SystemSettingsService] GLOBAL SYNC SUCCESSFUL');
      return true;
    } catch (err) {
      console.error('❌ [SystemSettingsService] FATAL SYNC ERROR:', err);
      return false;
    }
  }
}
