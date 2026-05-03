import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  'https://ljuiiodhdstiotthwxtn.supabase.co',
  'sb_secret_3w-ZHlwYQPSxTp39jzeLUw_T9Hoi2fb'
);

async function test() {
  const { data, error } = await supabase
    .from('customer_profile')
    .insert([{ user_id: '12345678-1234-1234-1234-123456789012', full_name: 'test' }])
    .select('customer_id');

  console.log('Insert error:', error);
}

test();
