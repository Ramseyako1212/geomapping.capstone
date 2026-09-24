/**
 * WB11 — Real white-box test: bay lock
 * Run: npm run test:wb11
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { withShopBayLock } from '../../src/utils/bay-scheduling-core';

test('WB11 withShopBayLock serializes concurrent bay assignments', async () => {
  let running = 0;
  let maxRunning = 0;

  await Promise.all(
    [1, 2, 3].map(() =>
      withShopBayLock('wb-shop-lock', async () => {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((r) => setTimeout(r, 20));
        running -= 1;
      })
    )
  );

  assert.equal(maxRunning, 1);
});
