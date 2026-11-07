/**
 * WASHQUEUE Data Wipe Script
 * Clears all customer, owner, shop, queue, transaction, and non-admin user data
 * while preserving Admin accounts (role = 'admin') and Admin profiles.
 *
 * Uses SUPABASE_URL + SUPABASE_SERVICE_KEY from packages/backend/.env
 * (or DATABASE_URL if present).
 *
 * Usage: npm run db:wipe-keep-admin
 */
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { Client as PgClient } from 'pg';

dotenv.config({ path: path.join(__dirname, '../../.env') });

const DUMMY_UUID = '00000000-0000-0000-0000-000000000000';

async function wipeViaSupabase(supabaseUrl: string, serviceKey: string) {
  console.log('📡 Connecting to Supabase via Service Key API...');
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  // Verify Admin accounts first
  const { data: admins, error: adminErr } = await supabase
    .from('users')
    .select('user_id, email, role')
    .eq('role', 'admin');

  if (adminErr) {
    console.error('❌ Failed to fetch admin accounts:', adminErr.message);
    process.exit(1);
  }

  console.log(`🛡️  Found ${admins?.length || 0} Admin account(s):`);
  admins?.forEach((a) => console.log(`   - ${a.email} (${a.user_id})`));

  if (!admins || admins.length === 0) {
    console.warn('⚠️ WARNING: No admin account found with role="admin"! Aborting wipe to prevent total loss of access.');
    process.exit(1);
  }

  // Tables to clear in reverse-dependency order (pk column, filter if any)
  const wipeSteps: Array<{ table: string; pk: string; filter?: (query: any) => any }> = [
    { table: 'analysis_results', pk: 'analysis_id' },
    { table: 'feedbacks', pk: 'feedback_id' },
    { table: 'point_transactions', pk: 'transaction_id' },
    { table: 'customer_shop_rewards', pk: 'shop_reward_id' },
    { table: 'rewards', pk: 'reward_id' },
    { table: 'service_records', pk: 'service_record_id' },
    { table: 'queue', pk: 'queue_id' },
    { table: 'walk_ins', pk: 'walkin_id' },
    { table: 'appointments', pk: 'appointment_id' },
    { table: 'employees', pk: 'employee_id' },
    { table: 'operating_hours', pk: 'hours_id' },
    { table: 'services', pk: 'service_id' },
    { table: 'shop_gallery_photos', pk: 'photo_id' },
    { table: 'shop_profiles', pk: 'shop_id' },
    { table: 'approved_business_records', pk: 'business_id' },
    { table: 'pending_shop_registrations', pk: 'pending_id' },
    { table: 'announcements', pk: 'announcement_id' },
    { table: 'infrastructure_gallery_photos', pk: 'photo_id' },
    { table: 'add_on_map_layers', pk: 'layer_id' },
    { table: 'notifications', pk: 'notification_id' },
    { table: 'audit_logs', pk: 'log_id' },
    { table: 'system_logs', pk: 'log_id' },
    { table: 'password_reset_tokens', pk: 'reset_token_id' },
    { table: 'refresh_tokens', pk: 'refresh_token_id' },
    { table: 'email_verification_tokens', pk: 'verification_token_id' },
    { table: 'customer_profile', pk: 'customer_id' },
    { table: 'owner_profile', pk: 'owner_id' },
    { table: 'users', pk: 'user_id', filter: (q) => q.neq('role', 'admin') },
  ];

  for (const step of wipeSteps) {
    let query = supabase.from(step.table).delete();
    if (step.filter) {
      query = step.filter(query);
    } else {
      query = query.neq(step.pk, DUMMY_UUID);
    }

    const { error, count } = await query;
    if (error) {
      // Table might not exist or might be empty, log notice
      console.log(`   └─ Table '${step.table}': Notice - ${error.message}`);
    } else {
      console.log(`   ├─ Cleared table '${step.table}'`);
    }
  }

  // Verification check
  const { data: remainingAdmins } = await supabase.from('users').select('email').eq('role', 'admin');
  const { count: remainingNonAdmins } = await supabase
    .from('users')
    .select('user_id', { count: 'exact', head: true })
    .neq('role', 'admin');

  console.log('\n================================================--');
  console.log('✅ Supabase Data Wipe Complete!');
  console.log(`- Retained Admin Users (${remainingAdmins?.length || 0}):`, remainingAdmins?.map((a) => a.email).join(', '));
  console.log(`- Remaining Non-Admin Users: ${remainingNonAdmins || 0}`);
  console.log('================================================--');
}

async function wipeViaPg(databaseUrl: string) {
  console.log('🐘 Connecting via direct PostgreSQL (DATABASE_URL)...');
  const sqlPath = path.join(__dirname, '../../sql/clear_all_keep_admin.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  const client = new PgClient({ connectionString: databaseUrl });
  await client.connect();

  try {
    const beforeAdmins = await client.query("SELECT email FROM users WHERE role = 'admin'");
    console.log(`Found ${beforeAdmins.rows.length} Admin user(s):`, beforeAdmins.rows.map((r) => r.email).join(', '));

    await client.query(sql);

    const afterAdmins = await client.query("SELECT email FROM users WHERE role = 'admin'");
    const nonAdmins = await client.query("SELECT COUNT(*) FROM users WHERE role <> 'admin'");

    console.log('\n================================================--');
    console.log('✅ PostgreSQL Data Wipe Complete!');
    console.log(`- Retained Admin Users (${afterAdmins.rows.length}):`, afterAdmins.rows.map((r) => r.email).join(', '));
    console.log(`- Remaining Non-Admin Users: ${nonAdmins.rows[0].count}`);
    console.log('================================================--');
  } finally {
    await client.end();
  }
}

async function main() {
  console.log('⚠️  Starting WASHQUEUE Data Wipe (Keeping Admin Accounts)...');

  const databaseUrl = process.env.DATABASE_URL?.trim();
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY?.trim();

  if (databaseUrl) {
    await wipeViaPg(databaseUrl);
  } else if (supabaseUrl && supabaseServiceKey) {
    await wipeViaSupabase(supabaseUrl, supabaseServiceKey);
  } else {
    console.error('❌ Error: Neither DATABASE_URL nor (SUPABASE_URL + SUPABASE_SERVICE_KEY) found in packages/backend/.env');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('❌ Wipe failed:', err);
  process.exit(1);
});
