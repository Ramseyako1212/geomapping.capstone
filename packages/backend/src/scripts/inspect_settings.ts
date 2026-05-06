
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY!;
const supabase = createClient(supabaseUrl, supabaseKey);

async function checkAll() {
  console.log('🧐 Inspecting system_settings table...');
  const { data, error } = await supabase
    .from('system_settings')
    .select('*');

  if (error) {
    console.error('❌ Query failed:', error);
  } else {
    console.log('📊 Current settings:', JSON.stringify(data, null, 2));
  }
}

checkAll();
