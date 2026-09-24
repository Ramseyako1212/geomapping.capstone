/**
 * WB13 — Real white-box test: OSRM routes (live network)
 * Run: npm run test:wb13
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';

test('WB13 OSRM returns live driving route between coordinates', async () => {
  const url =
    'https://router.project-osrm.org/route/v1/driving/122.9509,10.6765;122.966,10.737?overview=false&steps=false';
  const res = await fetch(url, { headers: { 'User-Agent': 'WashQueue/1.0 (whitebox-test)' } });
  const data = (await res.json()) as {
    routes?: { distance: number; duration: number }[];
  };

  assert.equal(res.ok, true);
  assert.ok((data.routes ?? []).length >= 1);
});
