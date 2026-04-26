import dotenv from 'dotenv';
import path from 'path';
import bcrypt from 'bcrypt';
import { createClient } from '@supabase/supabase-js';

// Load .env from the backend root
dotenv.config({ path: path.join(__dirname, '../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('Missing Supabase environment variables');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

async function createAdmin() {
  const email = 'rcinsoma.chmsu@gmail.com';
  const password = 'Ramseyako12#';
  const fullName = 'Ramsey Insoma';

  console.log(`🚀 Starting admin creation for: ${email}`);

  try {
    // 1. Hash the password
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // 2. Insert into users table
    const { data: userData, error: userError } = await supabase
      .from('users')
      .insert([
        {
          email: email.toLowerCase(),
          password_hash: passwordHash,
          role: 'admin',
          is_active: true,
        },
      ])
      .select()
      .single();

    if (userError) {
      if (userError.code === '23505') {
        console.error('❌ Error: This email is already registered.');
      } else {
        console.error('❌ Error creating user:', userError.message);
      }
      return;
    }

    const userId = userData.user_id;

    // 3. Insert into admin_profile table
    const { error: profileError } = await supabase
      .from('admin_profile')
      .insert([
        {
          user_id: userId,
          full_name: fullName,
        },
      ]);

    if (profileError) {
      console.error('❌ Error creating admin profile:', profileError.message);
      // Rollback: delete the user if profile fails
      await supabase.from('users').delete().eq('user_id', userId);
      return;
    }

    console.log('✅ Admin account created successfully!');
    console.log('-----------------------------------');
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    console.log('-----------------------------------');
    console.log('You can now log in to the Admin Dashboard.');

  } catch (error: any) {
    console.error('❌ Unexpected error:', error.message);
  }
}

createAdmin();
