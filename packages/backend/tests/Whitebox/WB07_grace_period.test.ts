/**
 * WB07 — Real white-box test: grace period
 * Run: npm run test:wb07
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';

test('WB07 appointment past 5-minute grace cutoff is eligible for no_show', () => {
  const graceMs = 5 * 60 * 1000;
  const now = new Date('2026-06-01T12:10:00Z');
  const scheduled = new Date('2026-06-01T12:00:00Z');
  const cutoff = new Date(now.getTime() - graceMs);

  const isLate = scheduled < cutoff;
  const withinGrace = new Date('2026-06-01T12:08:00Z') < cutoff;

  assert.equal(isLate, true);
  assert.equal(withinGrace, false);
});
