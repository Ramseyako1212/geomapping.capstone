/**
 * WB17 — Returned application must change flagged fields before resubmit
 * Run: npm run test:wb17
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import {
  getUnchangedReturnResubmitError,
  parseReturnedFieldCodes,
} from '../../src/utils/returned-registration-changes';

const base = {
  shop_name: 'Bianco Carwash',
  shop_address: 'Talisay City',
  latitude: 10.73,
  longitude: 122.96,
  contact_number: '+639108788258',
  business_permit_url: 'https://cdn.example/permit.jpg',
  personal_id_front_url: 'https://cdn.example/id-f.jpg',
  personal_id_back_url: 'https://cdn.example/id-b.jpg',
  shop_photo_url: 'https://cdn.example/shop.jpg',
  personal_id_type: 'National ID',
};

test('WB17 parses flagged fields from review_notes JSON', () => {
  const fields = parseReturnedFieldCodes(
    JSON.stringify({ fields: ['shop_name', 'latitude_longitude'], message: 'fix pin' }),
  );
  assert.deepEqual(fields, ['shop_name', 'latitude_longitude']);
});

test('WB17 blocks resubmit when returned shop_name did not change', () => {
  const err = getUnchangedReturnResubmitError(
    { fields: ['shop_name'] },
    base,
    { ...base, shop_name: '  bianco carwash  ' },
  );
  assert.ok(err);
  assert.match(String(err), /Resubmission blocked/i);
});

test('WB17 allows resubmit when flagged shop_name changed', () => {
  const err = getUnchangedReturnResubmitError(
    { fields: ['shop_name'] },
    base,
    { ...base, shop_name: 'Bianco Car Wash Plus' },
  );
  assert.equal(err, null);
});

test('WB17 blocks when map coords flagged but pin unchanged', () => {
  const err = getUnchangedReturnResubmitError(
    JSON.stringify({ fields: ['latitude_longitude'] }),
    base,
    { ...base, latitude: 10.7300001, longitude: 122.9600001 },
  );
  assert.ok(err);
});

test('WB17 allows when only document URL among flagged fields changed', () => {
  const err = getUnchangedReturnResubmitError(
    { fields: ['business_permit_url', 'shop_name'] },
    base,
    { ...base, business_permit_url: 'https://cdn.example/permit-v2.jpg' },
  );
  assert.equal(err, null);
});

test('WB17 other requires any detail change', () => {
  const blocked = getUnchangedReturnResubmitError({ fields: ['other'] }, base, { ...base });
  assert.ok(blocked);
  const allowed = getUnchangedReturnResubmitError(
    { fields: ['other'] },
    base,
    { ...base, shop_address: 'New address line' },
  );
  assert.equal(allowed, null);
});
