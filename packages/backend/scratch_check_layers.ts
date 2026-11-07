import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);

async function check() {
  const { data: layers } = await supabase.from('add_on_map_layers').select('name, layer_type, latitude, longitude, is_active');
  console.log('📍 Add-on Map Layers:', layers);
}
check();
