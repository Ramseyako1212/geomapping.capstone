/**
 * Applies packages/backend/sql/fix_auth_check_email_password.sql
 * Requires DATABASE_URL in packages/backend/.env (Supabase direct connection).
 *
 * Usage: npx ts-node --transpile-only src/scripts/fix_auth_check_constraint.ts
 */
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { Client } from 'pg';

dotenv.config({ path: path.join(__dirname, '../../.env') });

async function run() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('DATABASE_URL is missing in packages/backend/.env');
    process.exit(1);
  }

  const sqlPath = path.join(__dirname, '../../sql/fix_auth_check_email_password.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  const before = await client.query(
    "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'auth_check'",
  );
  console.log('Before:', before.rows[0]?.def ?? '(no auth_check constraint)');

  await client.query(sql);

  const after = await client.query(
    "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'auth_check'",
  );
  console.log('After:', after.rows[0]?.def ?? '(missing)');

  await client.end();
  console.log('auth_check constraint updated successfully.');
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
