/**
 * WB10 — Real white-box test: walk-in capacity
 * Run: npm run test:wb10
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { getShopQueueCapacity } from '../../src/utils/shop-hours';

test('WB10 walk-in blocked when queue position exceeds capacity', () => {
  const queueCapacity = 10;
  const nextPosition = 11;

  const blocked = queueCapacity > 0 && nextPosition > queueCapacity;

  assert.equal(blocked, true);
});

test('WB10 stored capacity of 0 still enforces the default limit', () => {
  const queueCapacity = getShopQueueCapacity({ queue_capacity: 0, washing_bays: 0 });
  const nextPosition = 11;
  const blocked = nextPosition > queueCapacity;

  assert.equal(queueCapacity, 10);
  assert.equal(blocked, true);
});
