/**
 * WB05 — Real white-box test: Google OAuth
 * Run: npm run test:wb05
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { OAuth2Client } from 'google-auth-library';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

test('WB05 invalid Google OAuth ID token is rejected', async () => {
  const clientId =
    process.env.GOOGLE_CLIENT_ID ||
    '795576483722-g733gnnvaoi0lad56u2bb4vgco7ag4n4.apps.googleusercontent.com';
  const client = new OAuth2Client(clientId);

  let errorMessage = '';
  try {
    await client.verifyIdToken({ idToken: 'invalid.whitebox.token', audience: clientId });
  } catch (err: any) {
    errorMessage = err?.message || String(err);
  }

  assert.ok(errorMessage.length > 0, 'expected Google verifyIdToken to throw');
});
