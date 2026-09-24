/**
 * WB15 — Real white-box test: shop approval (live database)
 * Run: npm run test:wb15
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

import supabase from '../../src/config/supabase';

test('WB15 approved shop registration has linked shop_profiles record', async () => {
  const { data: approved, error } = await supabase
    .from('pending_shop_registrations')
    .select('pending_id, shop_name, status')
    .eq('status', 'approved')
    .limit(1)
    .maybeSingle();

  assert.ok(!error, error?.message);
  assert.ok(approved?.pending_id);

  const { data: shop } = await supabase
    .from('shop_profiles')
    .select('shop_id, shop_name')
    .eq('shop_name', approved!.shop_name)
    .limit(1)
    .maybeSingle();

  assert.ok(shop?.shop_id);
});
