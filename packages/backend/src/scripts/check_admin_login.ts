import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import * as bcrypt from 'bcrypt';

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_KEY || ''
);

async function main() {
  const { data: admins, error } = await supabase
    .from('users')
    .select('user_id, email, role, is_active, is_email_verified, password_hash')
    .eq('role', 'admin');

  if (error) {
    console.error('query error', error);
    process.exit(1);
  }

  console.log('admin_count', admins?.length || 0);
  const candidates = [
    'AdminPassword123',
    'admin123',
    'Admin123!',
    'password',
    'WashQueue123',
    'admin@washqueue.com',
  ];

  for (const a of admins || []) {
    const hash = a.password_hash || '';
    console.log('---');
    console.log('email', a.email);
    console.log('active', a.is_active);
    console.log('verified', a.is_email_verified);
    console.log('hash_prefix', hash.slice(0, 20));
    console.log('hash_len', hash.length);

    for (const pw of candidates) {
      try {
        const ok = await bcrypt.compare(pw, hash);
        if (ok) console.log('MATCH password=', pw);
      } catch (e: any) {
        console.log('compare_err', e.message);
      }
    }

    // check known reset SQL hash
    const resetHash = '$2b$10$G.pDSWwQU7X2ppOYCOWMA.Fw3W20wtSwezx5iTQ4vsNxxjY7CFoNy';
    console.log('matches_reset_sql_hash', hash === resetHash);
  }

  // also list any user with admin in email
  const { data: maybe } = await supabase
    .from('users')
    .select('email, role, is_active')
    .ilike('email', '%admin%');
  console.log('emails_with_admin', maybe);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
