/**
 * Smoke test: per-shop loyalty wallets (earn/redeem isolation).
 * Run: npx ts-node --transpile-only src/scripts/smoke_shop_rewards.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import supabase from '../config/supabase';
import {
  applyShopServiceRewards,
  debitShopPoints,
  getShopLoyaltyRules,
  getShopWalletBalance,
  listCustomerShopWallets,
} from '../utils/shop-rewards';

async function main() {
  const results: Array<{ check: string; ok: boolean; detail: string }> = [];

  // 1) Table exists
  const { error: tableErr } = await supabase.from('customer_shop_rewards').select('shop_reward_id').limit(1);
  results.push({
    check: 'customer_shop_rewards table',
    ok: !tableErr,
    detail: tableErr ? tableErr.message : 'OK',
  });

  // 2) Pick two shops + one customer with existing wallet or any customer
  const { data: shops } = await supabase
    .from('shop_profiles')
    .select('shop_id, shop_name')
    .limit(2);

  if (!shops || shops.length < 2) {
    results.push({ check: 'need 2 shops', ok: false, detail: 'Not enough shops in DB' });
    print(results);
    process.exit(1);
  }

  const shopA = shops[0];
  const shopB = shops[1];

  const { data: walletRow } = await supabase
    .from('customer_shop_rewards')
    .select('customer_id')
    .limit(1)
    .maybeSingle();

  let customerId = walletRow?.customer_id as string | undefined;
  if (!customerId) {
    const { data: cust } = await supabase.from('customer_profile').select('customer_id').limit(1).maybeSingle();
    customerId = cust?.customer_id;
  }
  if (!customerId) {
    results.push({ check: 'need customer', ok: false, detail: 'No customer_profile row' });
    print(results);
    process.exit(1);
  }

  results.push({
    check: 'fixtures',
    ok: true,
    detail: `customer=${customerId.slice(0, 8)}… shopA=${shopA.shop_name} shopB=${shopB.shop_name}`,
  });

  // 3) Loyalty rules readable
  try {
    const rulesA = await getShopLoyaltyRules(shopA.shop_id);
    results.push({
      check: 'getShopLoyaltyRules',
      ok: !!rulesA,
      detail: rulesA
        ? `min=${rulesA.min_points_for_redemption} pts/${rulesA.points_per_percent}=% max=${rulesA.max_redeem_points}`
        : 'null',
    });
  } catch (e: any) {
    results.push({ check: 'getShopLoyaltyRules', ok: false, detail: e.message });
  }

  // 4) Grant 50 pts at shop A only
  const beforeA = await getShopWalletBalance(customerId, shopA.shop_id);
  const beforeB = await getShopWalletBalance(customerId, shopB.shop_id);

  try {
    await applyShopServiceRewards({
      customer_id: customerId,
      shop_id: shopA.shop_id,
      pointsToGrant: 50,
      pointsRedeemed: 0,
      service_record_id: null,
    });
    const afterA = await getShopWalletBalance(customerId, shopA.shop_id);
    const afterB = await getShopWalletBalance(customerId, shopB.shop_id);
    results.push({
      check: 'grant 50 pts at shop A only',
      ok: afterA === beforeA + 50 && afterB === beforeB,
      detail: `A: ${beforeA}→${afterA}, B unchanged: ${beforeB}→${afterB}`,
    });
  } catch (e: any) {
    results.push({ check: 'grant 50 pts at shop A only', ok: false, detail: e.message });
  }

  // 5) Cannot redeem shop B balance when only shop A has points
  try {
    const balB = await getShopWalletBalance(customerId, shopB.shop_id);
    const ok = await debitShopPoints({
      customer_id: customerId,
      shop_id: shopB.shop_id,
      amount: 10,
      notes: 'smoke test should fail',
    });
    results.push({
      check: 'debit shop B blocked when empty',
      ok: !ok && balB < 10,
      detail: ok ? 'ERROR: debit succeeded on empty shop B wallet' : `correctly rejected (balance=${balB})`,
    });
  } catch (e: any) {
    results.push({ check: 'debit shop B blocked when empty', ok: false, detail: e.message });
  }

  // 6) Can redeem from shop A if balance allows
  try {
    const balA = await getShopWalletBalance(customerId, shopA.shop_id);
    if (balA >= 10) {
      const ok = await debitShopPoints({
        customer_id: customerId,
        shop_id: shopA.shop_id,
        amount: 10,
        notes: 'smoke test redeem shop A',
      });
      const after = await getShopWalletBalance(customerId, shopA.shop_id);
      results.push({
        check: 'debit 10 pts from shop A',
        ok: ok && after === balA - 10,
        detail: `${balA}→${after}`,
      });
    } else {
      results.push({
        check: 'debit 10 pts from shop A',
        ok: true,
        detail: `skipped (balance ${balA} < 10)`,
      });
    }
  } catch (e: any) {
    results.push({ check: 'debit 10 pts from shop A', ok: false, detail: e.message });
  }

  // 7) listCustomerShopWallets
  try {
    const wallets = await listCustomerShopWallets(customerId);
    const hasA = wallets.some((w: any) => w.shop_id === shopA.shop_id);
    results.push({
      check: 'listCustomerShopWallets',
      ok: wallets.length > 0 && hasA,
      detail: `${wallets.length} wallet(s) for customer`,
    });
  } catch (e: any) {
    results.push({ check: 'listCustomerShopWallets', ok: false, detail: e.message });
  }

  // 8) Global rewards = sum of shop wallets
  const { data: globalRow } = await supabase
    .from('rewards')
    .select('current_balance')
    .eq('customer_id', customerId)
    .maybeSingle();
  const wallets = await listCustomerShopWallets(customerId);
  const sumWallets = wallets.reduce((s: number, w: any) => s + (Number(w.current_balance) || 0), 0);
  results.push({
    check: 'global balance matches sum of shop wallets',
    ok: Number(globalRow?.current_balance ?? 0) === sumWallets,
    detail: `global=${globalRow?.current_balance ?? 0} sum=${sumWallets}`,
  });

  print(results);
  const failed = results.filter((r) => !r.ok);
  process.exit(failed.length ? 1 : 0);
}

function print(results: Array<{ check: string; ok: boolean; detail: string }>) {
  console.log('\n=== Per-shop loyalty smoke test ===\n');
  for (const r of results) {
    console.log(`${r.ok ? '✅' : '❌'} ${r.check}`);
    console.log(`   ${r.detail}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
