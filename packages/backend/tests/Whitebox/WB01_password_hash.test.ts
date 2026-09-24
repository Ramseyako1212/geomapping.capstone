/**
 * WB01 — Real white-box test: password hashing
 * Run: npm run test:wb01
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

import { hashPassword, verifyPassword } from '../../src/utils/auth';

test('WB01 password hashing generates bcrypt hash and verifies credentials', async () => {
  const plain = 'Secret123!';
  const hash = await hashPassword(plain);

  assert.match(hash, /^\$2[aby]\$\d{2}\$/);
  assert.notEqual(hash, plain);
  assert.equal(await verifyPassword(plain, hash), true);
  assert.equal(await verifyPassword('Wrong!', hash), false);
});
