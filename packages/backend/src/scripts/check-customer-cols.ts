import * as dotenv from 'dotenv';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);

async function run() {
  const { data, error } = await sb.from('customer_profile').select('*').limit(2);
  if (error) { console.error('Error:', error.message, error.details); return; }
  console.log('customer_profile columns:', JSON.stringify(Object.keys(data?.[0] ?? {})));
  console.log('data:', JSON.stringify(data, null, 2));

  // Also check shop_profiles for lat/lng
  const { data: shop } = await sb.from('shop_profiles').select('shop_id, shop_name, latitude, longitude').limit(1);
  console.log('shop_profiles sample:', JSON.stringify(shop, null, 2));
}

run();
