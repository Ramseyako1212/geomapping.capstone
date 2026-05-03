
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function runMigration() {
  console.log('🚀 Starting Maintenance Mode Migration...');
  
  // We'll use RPC or just raw SQL if possible, 
  // but since we want to create a table, we'll use a direct psql command if we can,
  // or a supabase function.
  // Actually, I'll try to just check if the table exists by trying to select from it.
  
  try {
    const { error: checkError } = await supabase.from('system_settings').select('key').limit(1);
    
    if (checkError && checkError.code === '42P01') { // Table does not exist
      console.log('📦 Table "system_settings" does not exist. Please create it manually in the Supabase Dashboard SQL Editor:');
      console.log(`
        CREATE TABLE system_settings (
          key TEXT PRIMARY KEY,
          value JSONB
        );
        
        INSERT INTO system_settings (key, value) 
        VALUES ('maintenance_mode', '{"enabled": false, "message": "System is currently undergoing maintenance. Please try again later."}');
      `);
    } else {
      console.log('✅ Table "system_settings" already exists or reachable.');
      
      // Ensure the maintenance_mode record exists
      const { data, error: selectError } = await supabase
        .from('system_settings')
        .select('*')
        .eq('key', 'maintenance_mode')
        .single();
        
      if (!data) {
        console.log('📝 Initializing maintenance_mode record...');
        await supabase.from('system_settings').insert({
          key: 'maintenance_mode',
          value: { enabled: false, message: 'System is currently undergoing maintenance. Please try again later.' }
        });
      }
    }
  } catch (err) {
    console.error('❌ Migration failed:', err);
  }
}

runMigration();
