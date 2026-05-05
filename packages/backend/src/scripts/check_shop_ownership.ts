import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY || '';
const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function checkShopOwnership() {
  const shopId = 'f1cd014f-67af-4b02-b5ed-4ff946d6097d'; // jimber carwash
  console.log(`🔍 Checking ownership for shop: ${shopId}`);

  const { data: shop } = await supabase
    .from('shop_profiles')
    .select('*')
    .eq('shop_id', shopId)
    .single();

  console.log('Shop Profile:', shop);

  if (shop?.business_id) {
    const { data: business } = await supabase
      .from('approved_business_records')
      .select('*')
      .eq('business_id', shop.business_id)
      .maybeSingle();
    console.log('Approved Business Record:', business);

    if (business?.owner_id) {
      const { data: owner } = await supabase
        .from('owner_profile')
        .select('*')
        .eq('owner_id', business.owner_id)
        .single();
      console.log('Owner Profile:', owner);
    }
  }

  // Check bookings for this shop
  const { data: bookings } = await supabase
    .from('appointments')
    .select('*')
    .eq('shop_id', shopId);
  
  console.log(`Found ${bookings?.length} bookings for this shop.`);
  for (const b of (bookings || [])) {
    console.log(`- Booking ${b.appointment_id}: Status ${b.status}, Scheduled ${b.scheduled_datetime}`);
  }
}

checkShopOwnership();
