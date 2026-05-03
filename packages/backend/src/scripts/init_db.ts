
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY!;
const supabase = createClient(supabaseUrl, supabaseKey);

async function init() {
  console.log('🚀 Initializing System Settings Table...');
  
  try {
    // We use RPC to run SQL or we try to insert. 
    // Since we don't have a direct SQL runner here, let's try a simple insert to see if the table exists.
    const { error } = await supabase
      .from('system_settings')
      .upsert({ 
        key: 'maintenance_mode', 
        value: { enabled: false, message: 'System is currently under maintenance. We will be back shortly!' } 
      });

    if (error) {
      if (error.code === '42P01') {
        console.error('❌ Table "system_settings" does not exist.');
        console.log('Please run the following SQL in your Supabase Dashboard SQL Editor:');
        console.log(`
CREATE TABLE system_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO system_settings (key, value) 
VALUES ('maintenance_mode', '{"enabled": false, "message": "System is currently under maintenance. We will be back shortly!"}');
        `);
      } else {
        console.error('❌ Error:', error.message);
      }
    } else {
      console.log('✅ System Settings initialized successfully.');
    }
  } catch (err) {
    console.error('❌ Fatal Error:', err);
  }
}

init();
