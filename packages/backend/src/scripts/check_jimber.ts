import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function checkJimber() {
  console.log('🔍 Checking Jimber Carwash shops...');

  try {
    const { data: shops, error } = await supabase
      .from('shop_profiles')
      .select('*')
      .ilike('shop_name', '%jimber%');

    if (error) throw error;

    console.log(`Found ${shops?.length} shops matching "jimber":`);
    for (const s of (shops || [])) {
      console.log(`- ${s.shop_name} (ID: ${s.shop_id})`);
      const { data: services } = await supabase
        .from('services')
        .select('*')
        .eq('shop_id', s.shop_id);
      
      console.log(`  Services: ${services?.length}`);
      for (const svc of (services || [])) {
        console.log(`    - [${svc.is_active ? 'ACTIVE' : 'INACTIVE'}] ${svc.service_name}`);
      }
    }

  } catch (error: any) {
    console.error('❌ Error:', error.message);
  }
}

checkJimber();
