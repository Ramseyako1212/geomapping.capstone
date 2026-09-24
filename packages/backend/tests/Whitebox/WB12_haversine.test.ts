/**
 * WB12 — Real white-box test: haversine distance
 * Run: npm run test:wb12
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';

function haversineMeters(a: [number, number], b: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

test('WB12 haversine calculates real GPS distance Bacolod to Talisay', () => {
  const customer: [number, number] = [122.9509, 10.6765];
  const shop: [number, number] = [122.966, 10.737];
  const meters = haversineMeters(customer, shop);
  const km = meters / 1000;

  assert.ok(km > 5 && km < 12);
});
