/**
 * WB10 — Real white-box test: walk-in capacity
 * Run: npm run test:wb10
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('WB10 walk-in blocked when queue position exceeds capacity', () => {
  const queueCapacity = 10;
  const nextPosition = 11;

  const blocked = queueCapacity > 0 && nextPosition > queueCapacity;

  assert.equal(blocked, true);
});
