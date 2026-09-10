/**
 * Loads .env before white-box tests (must run via node --require).
 * Fixes "Missing Supabase credentials" when shop-rewards.ts imports supabase.
 */
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../../.env') });

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'whitebox-test-jwt-secret-minimum-32-characters-long';
process.env.REFRESH_SECRET =
  process.env.REFRESH_SECRET || 'whitebox-test-refresh-secret-minimum-32-characters';
