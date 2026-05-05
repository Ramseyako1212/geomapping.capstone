import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function checkRecentServices() {
  console.log('🔍 Checking recent services...');

  try {
    const { data: services, error } = await supabase
      .from('services')
      .select('*, shop_profiles(shop_name)')
      .order('service_id', { ascending: false }) // Assuming UUIDs or just looking for any new ones
      .limit(10);

    if (error) throw error;

    console.log('Recent services:');
    for (const s of (services || [])) {
      console.log(`- [${s.shop_profiles?.shop_name}] ${s.service_name} (₱${s.price}) Active: ${s.is_active}`);
    }

  } catch (error: any) {
    console.error('❌ Error:', error.message);
  }
}

checkRecentServices();
