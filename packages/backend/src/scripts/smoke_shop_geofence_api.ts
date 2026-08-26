/**
 * API smoke test for owner shop geofence.
 * Run (with API up): npx ts-node --transpile-only src/scripts/smoke_shop_geofence_api.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import supabase from '../config/supabase';
import { generateToken } from '../utils/auth';
import { OWNER_SHOP_GEOFENCE_ERROR } from '../utils/shop-geofence';

const BASE = process.env.API_BASE || 'http://127.0.0.1:3001';

const payloadBase = {
  shop_name: 'Geofence Smoke Shop',
  shop_address: 'Smoke Test Address, Bacolod',
  contact_number: '9123456789',
  business_permit_url: 'https://example.com/permit.jpg',
  personal_id_type: 'National ID',
  personal_id_front_url: 'https://example.com/front.jpg',
  personal_id_back_url: 'https://example.com/back.jpg',
};

async function postRegistration(token: string, lat: number, lng: number) {
  const res = await fetch(`${BASE}/api/owners/shop-registration`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...payloadBase,
      latitude: lat,
      longitude: lng,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, body };
}

async function main() {
  const results: Array<{ check: string; ok: boolean; detail: string }> = [];

  // Health
  try {
    const res = await fetch(`${BASE}/api/auth/status`);
    results.push({
      check: 'API reachable',
      ok: res.ok || res.status < 500,
      detail: `HTTP ${res.status}`,
    });
  } catch (e: any) {
    console.error('API not reachable at', BASE, e.message);
    process.exit(1);
  }

  const { data: owner, error } = await supabase
    .from('owner_profile')
    .select('user_id, owner_id')
    .not('user_id', 'is', null)
    .limit(1)
    .maybeSingle();

  if (error || !owner?.user_id) {
    console.error('No owner_profile with user_id found', error?.message);
    process.exit(1);
  }

  const token = generateToken({
    user_id: owner.user_id,
    role: 'owner',
    email: 'geofence-smoke@test.local',
  });

  // Outside zone must be rejected by geofence (before write)
  {
    const { status, body } = await postRegistration(token, 14.5995, 120.9842); // Manila
    const msg = String(body.error || '');
    const ok = status === 400 && msg.includes('Bacolod') && msg.includes('3rd District');
    results.push({
      check: 'POST shop-registration Manila -> blocked',
      ok,
      detail: ok ? msg.slice(0, 120) : `HTTP ${status} ${JSON.stringify(body).slice(0, 180)}`,
    });
  }

  // Outside zone #2
  {
    const { status, body } = await postRegistration(token, 10.7202, 122.5621); // Iloilo
    const msg = String(body.error || '');
    const ok = status === 400 && msg.includes('3rd District');
    results.push({
      check: 'POST shop-registration Iloilo -> blocked',
      ok,
      detail: ok ? 'blocked' : `HTTP ${status} ${JSON.stringify(body).slice(0, 180)}`,
    });
  }

  // Inside zone: must NOT return the geofence error.
  // May succeed or fail later (docs/profile) — either proves geofence passed.
  {
    const { status, body } = await postRegistration(token, 10.6765, 122.9509); // Bacolod
    const msg = String(body.error || '');
    const geofenceHit = msg === OWNER_SHOP_GEOFENCE_ERROR || msg.includes('3rd District');
    const ok = !geofenceHit && status !== 401 && status !== 403;
    results.push({
      check: 'POST shop-registration Bacolod -> not geofence-blocked',
      ok,
      detail: geofenceHit
        ? `UNEXPECTED geofence block: ${msg}`
        : `HTTP ${status} ${JSON.stringify(body).slice(0, 160)}`,
    });
  }

  // PUT shop-location outside
  {
    const res = await fetch(`${BASE}/api/owners/shop-location`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ latitude: 14.5995, longitude: 120.9842 }),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, any>;
    const msg = String(body.error || '');
    const ok = res.status === 400 && msg.includes('3rd District');
    results.push({
      check: 'PUT shop-location Manila -> blocked',
      ok,
      detail: ok ? 'blocked' : `HTTP ${res.status} ${JSON.stringify(body).slice(0, 160)}`,
    });
  }

  let failed = 0;
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.check}`);
    console.log(`       ${r.detail}`);
    if (!r.ok) failed += 1;
  }
  console.log(failed === 0 ? '\nALL API CHECKS PASSED' : `\n${failed} API CHECK(S) FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
