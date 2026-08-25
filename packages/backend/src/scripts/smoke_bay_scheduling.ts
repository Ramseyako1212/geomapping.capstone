/**
 * Smoke test for washing-bay scheduling.
 * Run: npx ts-node --transpile-only src/scripts/smoke_bay_scheduling.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import supabase from '../config/supabase';
import {
  assignBayForInterval,
  ensureShopBaysSynced,
  getAvailableBaysForWindow,
  getBayStatusBoard,
  getShopBaySettings,
} from '../utils/bay-scheduling';
import { getAvailableSlots } from '../utils/booking-discovery';

async function main() {
  const results: Array<{ check: string; ok: boolean; detail: string }> = [];

  // 1) Schema probe
  const { error: bayTableErr } = await supabase.from('shop_bays').select('bay_id').limit(1);
  const schemaReady = !bayTableErr;
  results.push({
    check: 'shop_bays table exists',
    ok: schemaReady,
    detail: bayTableErr
      ? `MISSING — run packages/backend/sql/add_shop_bays.sql (${bayTableErr.message})`
      : 'OK',
  });

  const { error: holdErr } = await supabase.from('appointments').select('bay_hold_end').limit(1);
  results.push({
    check: 'appointments.bay_hold_end column',
    ok: !holdErr,
    detail: holdErr
      ? `MISSING — run packages/backend/sql/add_bay_overlap_lock.sql (${holdErr.message})`
      : 'OK',
  });

  const { data: shop, error: shopErr } = await supabase
    .from('shop_profiles')
    .select('shop_id, shop_name, washing_bays, bay_buffer_minutes')
    .limit(1)
    .maybeSingle();

  if (shopErr || !shop) {
    // Older DBs may lack washing_bays too — try minimal select.
    const fallback = await supabase
      .from('shop_profiles')
      .select('shop_id, shop_name')
      .limit(1)
      .maybeSingle();
    if (fallback.error || !fallback.data) {
      results.push({
        check: 'load shop_profiles',
        ok: false,
        detail: shopErr?.message || fallback.error?.message || 'No shop_profiles row found',
      });
      print(results);
      process.exit(1);
    }
    results.push({
      check: 'load shop_profiles',
      ok: true,
      detail: `${fallback.data.shop_name} (${fallback.data.shop_id}) — bay columns not present yet`,
    });
    print(results);
    console.log('\n❌ Bay schema not applied yet. Apply SQL then re-run this script.');
    process.exit(2);
  }

  results.push({
    check: 'load shop_profiles',
    ok: true,
    detail: `${shop.shop_name} (${shop.shop_id}) washing_bays=${shop.washing_bays ?? 'n/a'} buffer=${(shop as any).bay_buffer_minutes ?? 'n/a'}`,
  });

  // 2) Settings helper
  try {
    const settings = await getShopBaySettings(supabase, shop.shop_id);
    results.push({
      check: 'getShopBaySettings',
      ok: settings.washingBays >= 1,
      detail: JSON.stringify(settings),
    });
  } catch (e: any) {
    results.push({ check: 'getShopBaySettings', ok: false, detail: e.message });
  }

  if (!schemaReady) {
    print(results);
    console.log('\n❌ Bay schema not applied yet. Apply SQL then re-run this script.');
    process.exit(2);
  }

  // 3) Sync bays to the shop's configured count (do not mutate live shops to 3)
  try {
    const { washingBays } = await getShopBaySettings(supabase, shop.shop_id);
    const bays = await ensureShopBaysSynced(supabase, shop.shop_id, washingBays);
    results.push({
      check: 'ensureShopBaysSynced',
      ok: bays.length === washingBays,
      detail: bays.map((b) => `${b.bay_number}:${b.label}`).join(', ') || '(none)',
    });
  } catch (e: any) {
    results.push({ check: 'ensureShopBaysSynced', ok: false, detail: e.message });
  }

  // 4) Live board
  try {
    const board = await getBayStatusBoard(supabase, shop.shop_id);
    const used = board.bays.filter((b) => b.is_used).length;
    results.push({
      check: 'getBayStatusBoard',
      ok: board.bays.length > 0,
      detail: `${board.bays.length} bays, ${used} used right now`,
    });
  } catch (e: any) {
    results.push({ check: 'getBayStatusBoard', ok: false, detail: e.message });
  }

  // 5) Assign for a far-future window (should get a bay if capacity exists)
  const start = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  start.setMinutes(0, 0, 0);
  try {
    const bayId = await assignBayForInterval(supabase, shop.shop_id, start, 30);
    results.push({
      check: 'assignBayForInterval (+7d, 30min)',
      ok: !!bayId,
      detail: bayId ? `assigned ${bayId}` : 'null (no free bay / capacity full)',
    });
  } catch (e: any) {
    results.push({ check: 'assignBayForInterval (+7d, 30min)', ok: false, detail: e.message });
  }

  // 6) Availability for walk-in picker
  try {
    const avail = await getAvailableBaysForWindow(supabase, shop.shop_id, start, 30);
    const free = avail.filter((b) => b.is_available).length;
    results.push({
      check: 'getAvailableBaysForWindow',
      ok: avail.length > 0,
      detail: `${free}/${avail.length} free`,
    });
  } catch (e: any) {
    results.push({ check: 'getAvailableBaysForWindow', ok: false, detail: e.message });
  }

  // 7) Slot discovery includes availableBays
  try {
    const dateStr = start.toISOString().slice(0, 10);
    const slots = await getAvailableSlots(supabase, shop.shop_id, dateStr, 60, 30);
    const withMeta = slots.filter((s) => typeof s.availableBays === 'number').length;
    results.push({
      check: 'getAvailableSlots exposes availableBays',
      ok: slots.length === 0 || withMeta === slots.length,
      detail: `${slots.length} slots, ${withMeta} with availableBays`,
    });
  } catch (e: any) {
    results.push({ check: 'getAvailableSlots exposes availableBays', ok: false, detail: e.message });
  }

  print(results);
  const failed = results.filter((r) => !r.ok);
  process.exit(failed.length ? 1 : 0);
}

function print(results: Array<{ check: string; ok: boolean; detail: string }>) {
  console.log('\n=== Bay scheduling smoke test ===\n');
  for (const r of results) {
    console.log(`${r.ok ? '✅' : '❌'} ${r.check}`);
    console.log(`   ${r.detail}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
