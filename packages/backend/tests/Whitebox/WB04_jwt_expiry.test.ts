/**
 * WB04 — Real white-box test: JWT expiry
 * Run: npm run test:wb04
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'whitebox-test-jwt-secret-minimum-32-characters-long';

import { verifyToken } from '../../src/utils/auth';

test('WB04 expired and malformed JWT tokens are rejected', () => {
  const expired = jwt.sign(
    { user_id: 'wb-expired', email: 'exp@test.com', role: 'customer' },
    process.env.JWT_SECRET!,
    { expiresIn: '-1s' }
  );

  const expiredResult = verifyToken(expired);
  const badResult = verifyToken('not-a-valid-jwt');

  assert.equal(expiredResult, null);
  assert.equal(badResult, null);
});
