import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import * as bcrypt from 'bcrypt';

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY || '';

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ Missing Supabase credentials in .env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function ensureAdmin() {
  console.log('🚀 Starting Admin Ensure Script...');

  try {
    // 1. Check if any admin exists
    const { data: admins, error: fetchError } = await supabase
      .from('users')
      .select('user_id, email')
      .eq('role', 'admin')
      .limit(1);

    if (fetchError) throw fetchError;

    let adminUserId: string;

    if (admins && admins.length > 0) {
      console.log(`✅ Admin user already exists: ${admins[0].email}`);
      adminUserId = admins[0].user_id;
    } else {
      console.log('📝 No admin user found. Creating default admin...');
      
      const email = 'admin@washqueue.com';
      const password = 'AdminPassword123';
      const password_hash = await bcrypt.hash(password, 10);

      const { data: newUser, error: insertError } = await supabase
        .from('users')
        .insert([
          {
            email,
            password_hash,
            role: 'admin',
            is_active: true,
            is_email_verified: true,
          },
        ])
        .select()
        .single();

      if (insertError) throw insertError;
      console.log(`✅ Default admin created: ${email}`);
      adminUserId = newUser.user_id;
    }

    // 2. Ensure admin profile exists
    const { data: profile, error: profileError } = await supabase
      .from('admin_profile')
      .select('admin_id')
      .eq('user_id', adminUserId)
      .maybeSingle();

    if (profileError) throw profileError;

    if (profile) {
      console.log('✅ Admin profile already exists.');
    } else {
      console.log('📝 Creating admin profile...');
      const { error: createProfileError } = await supabase
        .from('admin_profile')
        .insert([
          {
            user_id: adminUserId,
            full_name: 'System Administrator',
            contact_number: '09000000000',
          },
        ]);

      if (createProfileError) throw createProfileError;
      console.log('✅ Admin profile created successfully.');
    }

    console.log('🎉 Done! System is ready for admin approvals.');
  } catch (error: any) {
    console.error('❌ Error ensuring admin:', error.message);
    process.exit(1);
  }
}

ensureAdmin();
