/**
 * WB18 — Public map listing helpers
 * Run: npm run test:wb18
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import {
  uniqueLabelsCaseInsensitive,
  sanitizePublicAddress,
  isPlaceholderPublicShop,
  preferCompleteNearbyShops,
  resolveCateredVehicles,
  DEFAULT_CATERED_VEHICLES,
} from '../../src/utils/map-public';
import { getShopQueueCapacity } from '../../src/utils/shop-hours';

test('WB18 service names collapse case variants', () => {
  assert.deepEqual(
    uniqueLabelsCaseInsensitive(['Basic wash', 'Basic Wash', 'Bac to Zero', 'Bac To Zero']),
    ['Basic wash', 'Bac to Zero']
  );
});

test('WB18 placeholder and replacement addresses are stripped', () => {
  assert.equal(sanitizePublicAddress('???? Talisay'), 'Talisay');
  assert.equal(sanitizePublicAddress('???'), null);
  assert.equal(
    sanitizePublicAddress('Murcia, Negros Occidental, Philippines 🇵🇭'),
    'Murcia, Negros Occidental, Philippines'
  );
});

test('WB18 test shops are hidden from the public map', () => {
  assert.equal(isPlaceholderPublicShop({ shop_name: 'gghhgg' }), true);
  assert.equal(isPlaceholderPublicShop({ shop_name: 'ieie' }), true);
  assert.equal(isPlaceholderPublicShop({ shop_name: 'Mcdo' }), true);
  assert.equal(isPlaceholderPublicShop({ shop_name: 'Francis Carwash' }), false);
});

test('WB18 nearby duplicate shops keep the fuller listing', () => {
  const kept = preferCompleteNearbyShops([
    {
      shop_id: 'stub',
      shop_name: 'Francis',
      shop_address: 'Francis',
      latitude: 10.70075,
      longitude: 122.97377,
      service_names: [],
    },
    {
      shop_id: 'full',
      shop_name: 'Francis Carwash',
      shop_address: 'Talisay City, Negros Occidental',
      latitude: 10.7008,
      longitude: 122.9738,
      service_names: ['Basic Wash'],
      shop_photo_url: 'https://example.com/photo.jpg',
    },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].shop_id, 'full');
});

test('WB18 zero stored queue capacity still has a positive default', () => {
  assert.equal(getShopQueueCapacity({ queue_capacity: 0, washing_bays: 0 }), 10);
  assert.equal(getShopQueueCapacity({ queue_capacity: 0, washing_bays: 3 }), 30);
});

test('WB18 resolveCateredVehicles returns default standard vehicles for regular car wash', () => {
  const result = resolveCateredVehicles(
    { shop_name: 'Francis Carwash' },
    ['Basic Wash', 'Full Detail']
  );
  assert.deepEqual(result, ['Sedan', 'SUV', 'Motorcycle', 'Van', 'Pickup']);
});

test('WB18 resolveCateredVehicles parses explicit owner configuration in rules_description', () => {
  const result = resolveCateredVehicles({
    shop_name: 'Custom Auto Spa',
    rules_description: JSON.stringify({
      catered_vehicles: ['Sedan', 'SUV', 'Pickup'],
    }),
  });
  assert.deepEqual(result, ['Sedan', 'SUV', 'Pickup']);
});

test('WB18 resolveCateredVehicles detects motorcycle-only providers', () => {
  const result = resolveCateredVehicles(
    { shop_name: 'Speedy Moto Wash' },
    ['Motorcycle Wash', '2 Wheeler Polish']
  );
  assert.deepEqual(result, ['Motorcycle']);
});

