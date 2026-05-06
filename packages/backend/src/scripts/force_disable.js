
const { createClient } = require('@supabase/supabase-js');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Environment variables NOT FOUND. Path checked:', path.join(__dirname, '../../.env'));
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function forceDisable() {
  console.log('🛡️  FORCE DISABLING maintenance mode in DB...');
  const { data, error } = await supabase
    .from('system_settings')
    .upsert({ 
      key: 'maintenance_mode', 
      value: { enabled: false, message: 'System is back online.' } 
    }, { onConflict: 'key' })
    .select();

  if (error) {
    console.error('❌ Force disable failed:', error);
  } else {
    console.log('✅ DB update SUCCESSFUL:', JSON.stringify(data));
  }
}

forceDisable();
