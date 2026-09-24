/**
 * WB09 — Real white-box test: reward points
 * Run: npm run test:wb09
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import { computeRedeemDiscount, capRedeemAmount } from '../../src/utils/shop-rewards';

test('WB09 reward points compute correct discount for PHP 350 service', () => {
  const rules = {
    grants_reward_points: true,
    accepts_point_redemption: true,
    min_points_for_redemption: 0,
    points_per_percent: 10,
    max_discount_percent: 10,
    max_redeem_points: 100,
    reward_type: 'percent' as const,
  };

  const capped = capRedeemAmount(50, 80, 100);
  const discount = computeRedeemDiscount(350, 100, rules);

  assert.equal(capped, 50);
  assert.equal(discount, 35);
});
