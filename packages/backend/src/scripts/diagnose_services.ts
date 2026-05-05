import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function diagnoseServices() {
  console.log('🔍 Diagnosing Services...');

  try {
    // 1. List all shops
    const { data: shops, error: shopError } = await supabase
      .from('shop_profiles')
      .select('shop_id, shop_name, business_id');

    if (shopError) throw shopError;

    console.log(`Found ${shops?.length} shops:`);
    for (const shop of (shops || [])) {
      // 2. Check if business is approved
      const { data: business } = await supabase
        .from('approved_business_records')
        .select('business_id')
        .eq('business_id', shop.business_id)
        .maybeSingle();

      console.log(`\n🏪 Shop: ${shop.shop_name} (ID: ${shop.shop_id})`);
      console.log(`   Approved: ${!!business}`);

      // 3. List services for this shop
      const { data: services, error: serviceError } = await supabase
        .from('services')
        .select('*')
        .eq('shop_id', shop.shop_id);

      if (serviceError) throw serviceError;

      console.log(`   Services (${services?.length}):`);
      for (const svc of (services || [])) {
        console.log(`     - [${svc.is_active ? 'ACTIVE' : 'INACTIVE'}] ${svc.service_name} (₱${svc.price}) (ID: ${svc.service_id})`);
      }
    }

  } catch (error: any) {
    console.error('❌ Error:', error.message);
  }
}

diagnoseServices();
