/**
 * API smoke test for per-shop rewards endpoints.
 * Run: npx ts-node --transpile-only src/scripts/smoke_shop_rewards_api.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import supabase from '../config/supabase';
import { generateToken } from '../utils/auth';

const BASE = process.env.API_BASE || 'http://localhost:3001';

async function main() {
  const results: Array<{ check: string; ok: boolean; detail: string }> = [];

  const { data: cust } = await supabase
    .from('customer_profile')
    .select('customer_id, user_id')
    .limit(1)
    .maybeSingle();

  if (!cust?.user_id) {
    console.error('No customer with user_id found');
    process.exit(1);
  }

  const { data: shops } = await supabase.from('shop_profiles').select('shop_id, shop_name').limit(2);
  if (!shops || shops.length < 2) {
    console.error('Need 2 shops');
    process.exit(1);
  }

  const shopA = shops[0];
  const shopB = shops[1];
  const token = generateToken({ user_id: cust.user_id, role: 'customer' });
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // GET /api/rewards/my
  try {
    const res = await fetch(`${BASE}/api/rewards/my`, { headers });
    const body = (await res.json()) as Record<string, any>;
    const ok =
      res.status === 200 &&
      Array.isArray(body.shop_wallets) &&
      body.note?.includes('per shop');
    results.push({
      check: 'GET /api/rewards/my',
      ok,
      detail: ok
        ? `${body.shop_wallets.length} shop wallet(s), global=${body.rewards?.current_balance}`
        : `${res.status} ${JSON.stringify(body).slice(0, 120)}`,
    });
  } catch (e: any) {
    results.push({ check: 'GET /api/rewards/my', ok: false, detail: e.message });
  }

  // GET /api/rewards/my?shop_id=
  try {
    const res = await fetch(`${BASE}/api/rewards/my?shop_id=${shopA.shop_id}`, { headers });
    const body = (await res.json()) as Record<string, any>;
    const ok =
      res.status === 200 &&
      body.shop_wallet !== undefined &&
      body.shop_rules !== null &&
      body.shop_rules.min_points_for_redemption != null;
    results.push({
      check: 'GET /api/rewards/my?shop_id=',
      ok,
      detail: ok
        ? `${shopA.shop_name}: balance=${body.shop_wallet?.current_balance ?? 0}, min=${body.shop_rules.min_points_for_redemption}`
        : `${res.status} ${JSON.stringify(body).slice(0, 120)}`,
    });
  } catch (e: any) {
    results.push({ check: 'GET /api/rewards/my?shop_id=', ok: false, detail: e.message });
  }

  // POST /api/rewards/redeem at shop B with insufficient balance
  try {
    const res = await fetch(`${BASE}/api/rewards/redeem`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ shop_id: shopB.shop_id, points_to_redeem: 100 }),
    });
    const body = (await res.json()) as Record<string, any>;
    const ok = res.status === 400 && String(body.error || '').toLowerCase().includes('insufficient');
    results.push({
      check: 'POST /redeem blocked at empty shop',
      ok,
      detail: ok ? body.error : `${res.status} ${JSON.stringify(body)}`,
    });
  } catch (e: any) {
    results.push({ check: 'POST /redeem blocked at empty shop', ok: false, detail: e.message });
  }

  // Owner scoped customer lookup
  const { data: ownerUser } = await supabase
    .from('owner_profile')
    .select('user_id, owner_id')
    .limit(1)
    .maybeSingle();

  if (ownerUser?.user_id) {
    const ownerToken = generateToken({ user_id: ownerUser.user_id, role: 'owner' });
    const ownerHeaders = { Authorization: `Bearer ${ownerToken}` };
    try {
      const res = await fetch(`${BASE}/api/rewards/customer/${cust.customer_id}`, { headers: ownerHeaders });
      const body = (await res.json()) as Record<string, any>;
      const ok = res.status === 200 && body.scope === 'shop' && body.shop_id;
      results.push({
        check: 'GET /api/rewards/customer/:id (owner scoped)',
        ok,
        detail: ok
          ? `shop_id=${body.shop_id.slice(0, 8)}… balance=${body.rewards?.current_balance ?? 0}`
          : `${res.status} ${JSON.stringify(body).slice(0, 120)}`,
      });
    } catch (e: any) {
      results.push({ check: 'GET /api/rewards/customer/:id (owner scoped)', ok: false, detail: e.message });
    }
  } else {
    results.push({
      check: 'GET /api/rewards/customer/:id (owner scoped)',
      ok: true,
      detail: 'skipped — no owner_profile row',
    });
  }

  console.log('\n=== Per-shop loyalty API smoke test ===\n');
  for (const r of results) {
    console.log(`${r.ok ? '✅' : '❌'} ${r.check}`);
    console.log(`   ${r.detail}`);
  }

  const failed = results.filter((r) => !r.ok);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
