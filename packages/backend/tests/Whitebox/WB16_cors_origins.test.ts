/**
 * WB16 — Web app CORS allowlist
 * Run: npm run test:wb16
 *
 * Flutter web login/register calls the Fly.io API from the page origin. If that
 * origin is blocked, the browser reports ClientException: Failed to fetch.
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { isAllowedCorsOrigin } from '../../src/config/env';

const allowlist = [
  'http://localhost:3000',
  'https://matcher-overbook-untwist.ngrok-free.dev',
];

test('WB16 allows Fly.io and local Flutter web origins', () => {
  assert.equal(isAllowedCorsOrigin('https://washqueue-api.fly.dev', allowlist), true);
  assert.equal(isAllowedCorsOrigin('https://washqueue-admin.fly.dev', allowlist), true);
  assert.equal(isAllowedCorsOrigin('http://192.168.1.10:8080', allowlist), true);
  assert.equal(isAllowedCorsOrigin('http://10.0.0.5:12345', allowlist), true);
  assert.equal(isAllowedCorsOrigin('http://172.16.5.4:8080', allowlist), true);
  assert.equal(isAllowedCorsOrigin('http://[::1]:8080', allowlist), true);
  assert.equal(isAllowedCorsOrigin('http://localhost:55221', allowlist), true);
  assert.equal(isAllowedCorsOrigin('http://127.0.0.1:9999', allowlist), true);
});

test('WB16 still rejects arbitrary public websites', () => {
  assert.equal(isAllowedCorsOrigin('https://evil.example', allowlist), false);
  assert.equal(isAllowedCorsOrigin('https://google.com', allowlist), false);
  assert.equal(isAllowedCorsOrigin('http://10.attacker.com', allowlist), false);
  assert.equal(isAllowedCorsOrigin('https://geomapping-capstone.onrender.com', allowlist), false);
  assert.equal(isAllowedCorsOrigin('https://web-ten-fawn-58.vercel.app', allowlist), false);
});
