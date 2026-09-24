import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import * as bcrypt from 'bcrypt';

dotenv.config({ path: path.join(__dirname, '../../.env') });

const PASSWORD = 'AdminPassword123';
const EMAILS = ['admin@washqueue.com', 'rcinsoma.chmsu@gmail.com'];

const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_KEY || ''
);

async function ensureAdmin(email: string, hash: string) {
  const emailLower = email.toLowerCase();
  const { data: existing } = await supabase
    .from('users')
    .select('user_id, email, role')
    .eq('email', emailLower)
    .maybeSingle();

  let userId: string;
  if (existing) {
    const { error } = await supabase
      .from('users')
      .update({
        password_hash: hash,
        role: 'admin',
        is_active: true,
        is_email_verified: true,
      })
      .eq('user_id', existing.user_id);
    if (error) throw error;
    userId = existing.user_id;
    console.log('updated', emailLower);
  } else {
    const { data: created, error } = await supabase
      .from('users')
      .insert([
        {
          email: emailLower,
          password_hash: hash,
          role: 'admin',
          is_active: true,
          is_email_verified: true,
        },
      ])
      .select()
      .single();
    if (error) throw error;
    userId = created.user_id;
    console.log('created', emailLower);
  }

  const { data: profile } = await supabase
    .from('admin_profile')
    .select('admin_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (!profile) {
    await supabase.from('admin_profile').insert([
      {
        user_id: userId,
        full_name: emailLower.startsWith('admin@') ? 'System Administrator' : 'Ramsey Insoma',
        contact_number: '09000000000',
      },
    ]);
    console.log('profile_created', emailLower);
  }
}

async function main() {
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (const email of EMAILS) {
    await ensureAdmin(email, hash);
  }

  for (const email of EMAILS) {
    const res = await fetch('http://localhost:3001/api/auth/email-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD, role: 'admin' }),
    });
    console.log('login', email, res.status);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
