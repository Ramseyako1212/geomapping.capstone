/**
 * Live verification of owner shop geofence helper + optional HTTP probe.
 * Run from packages/backend:
 *   npx ts-node --transpile-only scripts/verify-shop-geofence.ts
 */
import {
  getOwnerShopZoneName,
  isOwnerShopLocationAllowed,
  OWNER_SHOP_GEOFENCE_ERROR,
} from '../src/utils/shop-geofence';

type Case = {
  label: string;
  lat: number;
  lng: number;
  expectAllowed: boolean;
};

const cases: Case[] = [
  { label: 'Bacolod downtown', lat: 10.6765, lng: 122.9509, expectAllowed: true },
  { label: 'Talisay', lat: 10.737, lng: 122.966, expectAllowed: true },
  { label: 'Silay', lat: 10.854, lng: 122.968, expectAllowed: true },
  { label: 'Victorias', lat: 10.901, lng: 123.078, expectAllowed: true },
  { label: 'E.B. Magalona', lat: 10.8389, lng: 122.9744, expectAllowed: true },
  { label: 'Murcia', lat: 10.605, lng: 123.041, expectAllowed: true },
  { label: 'Iloilo City', lat: 10.7202, lng: 122.5621, expectAllowed: false },
  { label: 'Manila', lat: 14.5995, lng: 120.9842, expectAllowed: false },
  { label: 'Cebu City', lat: 10.3157, lng: 123.8854, expectAllowed: false },
  { label: 'Ocean west of Bacolod', lat: 10.67, lng: 122.7, expectAllowed: false },
];

let failed = 0;
console.log('=== Unit: isOwnerShopLocationAllowed ===');
for (const c of cases) {
  const allowed = isOwnerShopLocationAllowed(c.lat, c.lng);
  const zone = getOwnerShopZoneName(c.lat, c.lng);
  const ok = allowed === c.expectAllowed;
  if (!ok) failed += 1;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${c.label.padEnd(22)} allowed=${String(allowed).padEnd(5)} zone=${zone ?? '-'}`,
  );
}

console.log('\nError message present:', OWNER_SHOP_GEOFENCE_ERROR.length > 40 ? 'yes' : 'no');

async function probeApi() {
  const bases = [
    process.env.API_BASE_URL,
    'http://127.0.0.1:3001/api',
    'http://127.0.0.1:3100/api',
    'https://matcher-overbook-untwist.ngrok-free.dev/api',
  ].filter(Boolean) as string[];

  console.log('\n=== HTTP: unauthenticated shop-registration probe ===');
  for (const base of bases) {
    const url = `${base.replace(/\/$/, '')}/owners/shop-registration`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': '1',
        },
        body: JSON.stringify({
          shop_name: 'Geofence Probe Shop',
          shop_address: 'Test',
          latitude: 14.5995,
          longitude: 120.9842,
          contact_number: '9123456789',
          business_permit_url: 'https://example.com/permit.jpg',
          personal_id_type: 'National ID',
          personal_id_front_url: 'https://example.com/front.jpg',
          personal_id_back_url: 'https://example.com/back.jpg',
        }),
      });
      const text = await res.text();
      let body: any = text;
      try {
        body = JSON.parse(text);
      } catch {
        /* keep text */
      }
      console.log(`${base} -> HTTP ${res.status}`);
      console.log(
        `  body: ${typeof body === 'string' ? body.slice(0, 180) : JSON.stringify(body).slice(0, 180)}`,
      );
      // Without auth we expect 401/403; geofence runs after auth in this route.
      // Still useful to know API is reachable with current code.
    } catch (err: any) {
      console.log(`${base} -> UNREACHABLE (${err?.message || err})`);
    }
  }
}

probeApi()
  .then(() => {
    console.log(`\nUnit result: ${failed === 0 ? 'ALL PASSED' : `${failed} FAILED`}`);
    process.exit(failed === 0 ? 0 : 1);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
