import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  'https://ljuiiodhdstiotthwxtn.supabase.co',
  'sb_secret_3w-ZHlwYQPSxTp39jzeLUw_T9Hoi2fb'
);

async function test() {
  const userId = 'af733233-62d2-4697-9bfe-77d064587bc0';
  
  const { data: publicUser } = await supabase.from('users').select('*').eq('user_id', userId);
  console.log('public.users:', publicUser);

  const { data: authUser } = await supabase.auth.admin.getUserById(userId);
  console.log('auth.users:', authUser?.user?.id ? 'Exists' : 'Not found');
  
  const { data: profile } = await supabase.from('customer_profile').select('*').eq('user_id', userId);
  console.log('customer_profile:', profile);
}

test();
