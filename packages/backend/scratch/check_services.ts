import 'dotenv/config';
import { supabase } from '../src/config/supabase';

async function check() {
  const { data, error } = await supabase
    .from('services')
    .select('service_id, service_name, is_active, shop_id');
  
  if (error) {
    console.error('Error fetching services:', error);
    return;
  }
  
  console.log('--- Services Check ---');
  data.forEach(s => {
    console.log(`[${s.is_active}] ${s.service_name} (ID: ${s.service_id}, Shop: ${s.shop_id})`);
  });
  console.log('--- End of Check ---');
}

check();
