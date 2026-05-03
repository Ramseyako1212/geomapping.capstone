import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  'https://ljuiiodhdstiotthwxtn.supabase.co',
  'sb_secret_3w-ZHlwYQPSxTp39jzeLUw_T9Hoi2fb'
);

async function test() {
  const { data, error } = await supabase
    .from('point_transactions')
    .select(`
      transaction_id,
      shop_profiles ( shop_id, shop_name )
    `)
    .limit(1);
    
  console.log('Rewards query:', JSON.stringify({ data, error }, null, 2));

  const { data: data2, error: err2 } = await supabase
    .from('appointments')
    .select(`
      appointment_id,
      shop_profiles ( shop_id, shop_name ),
      services ( service_id, service_name )
    `)
    .limit(1);

  console.log('Bookings query:', JSON.stringify({ data: data2, error: err2 }, null, 2));
}

test();
