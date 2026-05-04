
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY!;
const supabase = createClient(supabaseUrl, supabaseKey);

async function migrate() {
  console.log('🚀 Starting Database Migration: Adding Shop Photo & Capacity Columns...');

  // Note: Since Supabase JS client doesn't support ALTER TABLE directly,
  // we recommend running this SQL in the Supabase Dashboard SQL Editor.
  // However, we can try to "probe" or use a specialized edge function if available.
  // Here, we provide the SQL for the user and attempt to check if the columns exist.

  const sql = `
-- 1. Add columns to pending_shop_registrations
ALTER TABLE pending_shop_registrations 
ADD COLUMN IF NOT EXISTS shop_photo_url TEXT,
ADD COLUMN IF NOT EXISTS queue_capacity INTEGER;

-- 2. Add column to shop_profiles
ALTER TABLE shop_profiles 
ADD COLUMN IF NOT EXISTS shop_photo_url TEXT;

-- 3. Update Audit Logs for shop registration
-- (Optional but recommended for consistency)
`;

  console.log('------------------------------------------------------------');
  console.log('PLEASE RUN THE FOLLOWING SQL IN YOUR SUPABASE SQL EDITOR:');
  console.log('------------------------------------------------------------');
  console.log(sql);
  console.log('------------------------------------------------------------');

  try {
    // Attempt to verify if columns exist by selecting them
    const { error: error1 } = await supabase.from('pending_shop_registrations').select('shop_photo_url').limit(1);
    const { error: error2 } = await supabase.from('shop_profiles').select('shop_photo_url').limit(1);

    if (error1 || error2) {
      console.log('❌ Verification failed: Columns are likely missing.');
      console.log('Please apply the SQL above to fix the "Owner Shop Registration" feature.');
    } else {
      console.log('✅ Verification success: Columns already exist or were successfully added!');
    }
  } catch (err) {
    console.error('❌ Migration Check Error:', err);
  }
}

migrate();
