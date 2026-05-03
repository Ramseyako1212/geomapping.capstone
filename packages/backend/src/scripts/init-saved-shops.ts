const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function init() {
  console.log('Checking for saved_shops table...');
  try {
    const { error } = await supabase.from('saved_shops').select('id').limit(1);
    if (error && error.code === '42P01') {
      console.log('Table missing. Creating via RPC or informing user...');
      // Note: We can't easily create tables via JS client unless there is an RPC.
      // But we can try to insert and see.
      console.warn('Please run this SQL in your Supabase SQL Editor:');
      console.log(`
        CREATE TABLE IF NOT EXISTS saved_shops (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
          shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
          UNIQUE(user_id, shop_id)
        );
      `);
    } else {
      console.log('Table already exists.');
    }
  } catch (e) {
    console.error(e);
  }
}

init();
