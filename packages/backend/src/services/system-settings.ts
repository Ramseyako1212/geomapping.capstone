
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY!;
const supabase = createClient(supabaseUrl, supabaseKey);

export interface MaintenanceStatus {
  enabled: boolean;
  message: string;
}

export class SystemSettingsService {
  private static cache: { [key: string]: { value: any, expiry: number } } = {};
  private static CACHE_TTL = 5000; // 5 seconds

  static async getMaintenanceStatus(): Promise<MaintenanceStatus> {
    const cacheKey = 'maintenance_mode';
    const now = Date.now();

    if (this.cache[cacheKey] && this.cache[cacheKey].expiry > now) {
      return this.cache[cacheKey].value;
    }

    try {
      const { data, error } = await supabase
        .from('system_settings')
        .select('value')
        .eq('key', 'maintenance_mode')
        .single();

      if (error || !data) {
        return { enabled: false, message: '' };
      }

      const status = data.value as MaintenanceStatus;
      this.cache[cacheKey] = { value: status, expiry: now + this.CACHE_TTL };
      return status;
    } catch (err) {
      console.error('Error fetching maintenance status:', err);
      return { enabled: false, message: '' };
    }
  }

  static async updateMaintenanceStatus(status: MaintenanceStatus): Promise<boolean> {
    try {
      console.log('💾 [SystemSettingsService] FORCING database sync...');
      
      // Try update first
      const { data: updateData, error: updateError } = await supabase
        .from('system_settings')
        .update({ 
          value: status,
          updated_at: new Date().toISOString()
        })
        .eq('key', 'maintenance_mode')
        .select();

      if (updateError) {
        console.error('⚠️ Update failed, trying insert...', updateError.message);
      }

      // If no rows were updated, it means the key doesn't exist yet
      if (!updateData || updateData.length === 0) {
        const { error: insertError } = await supabase
          .from('system_settings')
          .insert({ 
            key: 'maintenance_mode', 
            value: status 
          });
          
        if (insertError) throw insertError;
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
