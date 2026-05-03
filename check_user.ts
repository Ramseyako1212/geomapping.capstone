import supabase from './packages/backend/src/config/supabase';

async function checkUser() {
  const email = 'rinsoma67@gmail.com';
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('email', email)
    .maybeSingle();

  if (error) {
    console.error('Error fetching user:', error);
    return;
  }

  if (data) {
    console.log('User found:', data);
  } else {
    console.log('User NOT found with email:', email);
  }
}

checkUser();
