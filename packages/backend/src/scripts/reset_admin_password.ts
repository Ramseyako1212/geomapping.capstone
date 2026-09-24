import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import * as bcrypt from 'bcrypt';

dotenv.config({ path: path.join(__dirname, '../../.env') });

const EMAIL = 'admin@washqueue.com';
const PASSWORD = 'AdminPassword123';

const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_KEY || ''
);

async function main() {
  const { data: admins, error } = await supabase
    .from('users')
    .select('user_id, email, role, is_active, is_email_verified, password_hash')
    .eq('role', 'admin');

  if (error) throw error;

  console.log('admins_found', admins?.length || 0);
  for (const a of admins || []) {
    console.log({
      email: a.email,
      active: a.is_active,
      verified: a.is_email_verified,
      hash_prefix: (a.password_hash || '').slice(0, 25),
    });
    if (a.password_hash) {
      const ok = await bcrypt.compare(PASSWORD, a.password_hash);
      console.log('current_matches_AdminPassword123', ok);
    }
  }

  const hash = await bcrypt.hash(PASSWORD, 10);

  if (!admins || admins.length === 0) {
    console.log('creating admin', EMAIL);
    const { data: newUser, error: insertError } = await supabase
      .from('users')
      .insert([
        {
          email: EMAIL,
          password_hash: hash,
          role: 'admin',
          is_active: true,
          is_email_verified: true,
        },
      ])
      .select()
      .single();
    if (insertError) throw insertError;

    await supabase.from('admin_profile').insert([
      {
        user_id: newUser.user_id,
        full_name: 'System Administrator',
        contact_number: '09000000000',
      },
    ]);
    console.log('created', EMAIL);
  } else {
    // Reset ALL admin passwords to known value + reactivate
    for (const a of admins) {
      const { error: updErr } = await supabase
        .from('users')
        .update({
          password_hash: hash,
          is_active: true,
          is_email_verified: true,
        })
        .eq('user_id', a.user_id);
      if (updErr) throw updErr;
      console.log('reset_password_for', a.email);

      // ensure profile
      const { data: profile } = await supabase
        .from('admin_profile')
        .select('admin_id')
        .eq('user_id', a.user_id)
        .maybeSingle();
      if (!profile) {
        await supabase.from('admin_profile').insert([
          {
            user_id: a.user_id,
            full_name: 'System Administrator',
            contact_number: '09000000000',
          },
        ]);
        console.log('created_admin_profile_for', a.email);
      }

      // clear refresh tokens
      await supabase.from('refresh_tokens').delete().eq('user_id', a.user_id);
    }
  }

  // verify login path locally with bcrypt
  const { data: verify } = await supabase
    .from('users')
    .select('email, password_hash')
    .eq('role', 'admin');
  for (const a of verify || []) {
    const ok = await bcrypt.compare(PASSWORD, a.password_hash || '');
    console.log('verify', a.email, ok);
  }

  console.log('DONE');
  console.log('EMAIL', EMAIL);
  console.log('PASSWORD', PASSWORD);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
