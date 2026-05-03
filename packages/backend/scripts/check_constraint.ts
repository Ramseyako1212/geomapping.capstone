import * as dotenv from 'dotenv';
dotenv.config();
import { Client } from 'pg';

async function run() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const res = await client.query("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'auth_check'");
  console.log(res.rows[0]);
  await client.end();
}
run();
