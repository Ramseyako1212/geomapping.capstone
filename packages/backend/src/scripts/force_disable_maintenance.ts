
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY!;
const supabase = createClient(supabaseUrl, supabaseKey);

async function forceDisable() {
  console.log('🛡️ Attempting to FORCE DISABLE maintenance mode...');
  const { error } = await supabase
    .from('system_settings')
    .upsert({ 
      key: 'maintenance_mode', 
      value: { enabled: false, message: 'System is back online.' } 
    }, { onConflict: 'key' });

  if (error) {
    console.error('❌ Force disable failed:', error);
  } else {
    console.log('✅ Force disable SUCCESSFUL. Check the app now.');
  }
}

forceDisable();
