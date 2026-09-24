/**
 * WB02 — Real white-box test: credential + JWT
 * Run: npm run test:wb02
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'whitebox-test-jwt-secret-minimum-32-characters-long';

import { hashPassword, verifyPassword, generateToken, verifyToken } from '../../src/utils/auth';

test('WB02 valid credentials verify password and issue decodable JWT', async () => {
  const email = 'whitebox-customer@test.local';
  const password = 'Secret123!';
  const hash = await hashPassword(password);

  assert.equal(await verifyPassword(password, hash), true);

  const token = generateToken({ user_id: 'wb-user-1', email, role: 'customer' });
  const decoded = verifyToken(token);

  assert.ok(token.length > 20);
  assert.equal(decoded?.email, email);
  assert.equal(decoded?.role, 'customer');
});
