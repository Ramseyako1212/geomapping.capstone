import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY!;
const supabase = createClient(supabaseUrl, supabaseKey);

async function verify() {
  console.log('=== VERIFYING SEED DATA ===\n');

  try {
    // Check users
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('user_id, email, role')
      .eq('role', 'owner')
      .limit(5);

    console.log(`👤 Owner Users: ${users?.length || 0}`);
    if (users && users.length > 0) {
      console.log('   ', users.map(u => `${u.email} (${u.user_id})`).join('\n    '));
    }

    // Check owner profiles
    const { data: profiles } = await supabase
      .from('owner_profile')
      .select('owner_id, user_id, full_name')
      .limit(5);

    console.log(`\n🏪 Owner Profiles: ${profiles?.length || 0}`);

    // Check approved businesses
    const { data: businesses } = await supabase
      .from('approved_business_records')
      .select('business_id, owner_id')
      .limit(5);

    console.log(`\n✅ Approved Businesses: ${businesses?.length || 0}`);

    // Check shops
    const { data: shops } = await supabase
      .from('shop_profiles')
      .select('shop_id, business_id, shop_name, latitude, longitude, queue_capacity')
      .limit(5);

    console.log(`\n🛁 Shop Profiles: ${shops?.length || 0}`);
    if (shops && shops.length > 0) {
      shops.forEach(s => {
        console.log(`   ${s.shop_name}: (${s.latitude}, ${s.longitude}) - Cap: ${s.queue_capacity}`);
      });
    }

    // Check feedbacks (for ratings)
    const { data: feedbacks } = await supabase
      .from('feedbacks')
      .select('shop_id, emoji_rating')
      .limit(10);

    console.log(`\n⭐ Feedbacks: ${feedbacks?.length || 0}`);

  } catch (e) {
    console.error('Error:', e);
  }
}

verify();
