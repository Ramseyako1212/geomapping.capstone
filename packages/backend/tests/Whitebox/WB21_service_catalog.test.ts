/**
 * WB21 — White-box test: Car wash service catalog with vehicle size categories and inclusions
 * Run: npx jest tests/Whitebox/WB21_service_catalog.test.ts
 */
import { test } from '@jest/globals';
import assert from 'node:assert/strict';
import {
  parseServiceCatalog,
  serializeServiceCatalog,
  resolveServicePricingAndDuration,
  inferVehicleSize,
  isCompatibleAddon,
} from '../../src/utils/service-catalog';

test('WB21: serializeServiceCatalog & parseServiceCatalog round-trip', () => {
  const catalog = serializeServiceCatalog({
    description: 'Our top-rated exterior wash with hand drying.',
    inclusions: ['Exterior wash', 'Hand dry', 'Tire shine'],
    price_small: 120,
    duration_small: 20,
    price_medium: 150,
    duration_medium: 30,
    price_big: 200,
    duration_big: 45,
  });

  const parsed = parseServiceCatalog({
    service_id: 's-1',
    shop_id: 'shop-1',
    service_name: 'Basic Wash',
    service_description: catalog.serialized,
    price: 150,
    estimated_duration_minutes: 30,
  });

  assert.equal(parsed.service_description, 'Our top-rated exterior wash with hand drying.');
  assert.deepEqual(parsed.inclusions, ['Exterior wash', 'Hand dry', 'Tire shine']);
  assert.equal(parsed.tiers.Small.price, 120);
  assert.equal(parsed.tiers.Small.duration_minutes, 20);
  assert.equal(parsed.tiers.Medium.price, 150);
  assert.equal(parsed.tiers.Medium.duration_minutes, 30);
  assert.equal(parsed.tiers.Big.price, 200);
  assert.equal(parsed.tiers.Big.duration_minutes, 45);
});

test('WB21: parseServiceCatalog handles legacy plaintext descriptions cleanly', () => {
  const legacy = parseServiceCatalog({
    service_id: 's-legacy',
    shop_id: 'shop-1',
    service_name: 'Classic Wash',
    service_description: 'Standard car wash and vacuum',
    price: 180,
    estimated_duration_minutes: 35,
  });

  assert.equal(legacy.service_kind, 'main');
  assert.deepEqual(legacy.compatible_service_ids, []);
  assert.equal(legacy.service_description, 'Standard car wash and vacuum');
  assert.ok(legacy.inclusions.length > 0);
  // Default tiers derived from base price & duration
  assert.equal(legacy.tiers.Medium.price, 180);
  assert.equal(legacy.tiers.Medium.duration_minutes, 35);
  assert.equal(legacy.tiers.Small.price, 153); // 180 * 0.85
  assert.equal(legacy.tiers.Big.price, 234); // 180 * 1.3
});

test('WB21: inferVehicleSize classifies common vehicle types correctly', () => {
  assert.equal(inferVehicleSize('Hatchback', 'Toyota Yaris'), 'Small');
  assert.equal(inferVehicleSize('Sedan', 'Honda Civic'), 'Medium');
  assert.equal(inferVehicleSize('Crossover', 'Subaru XV'), 'Medium');
  assert.equal(inferVehicleSize('SUV', 'Toyota Fortuner'), 'Big');
  assert.equal(inferVehicleSize('Pickup', 'Ford Ranger'), 'Big');
  assert.equal(inferVehicleSize('Van', 'Toyota HiAce'), 'Big');
});

test('WB21: resolveServicePricingAndDuration resolves explicit size tier', () => {
  const catalog = serializeServiceCatalog({
    description: 'Full treatment',
    inclusions: ['Wash', 'Wax', 'Vacuum'],
    tiers: {
      small: { price: 250, duration_minutes: 25, enabled: true },
      medium: { price: 300, duration_minutes: 40, enabled: true },
      big: { price: 400, duration_minutes: 60, enabled: true },
    },
  });

  const service = {
    service_id: 's-tiered',
    shop_id: 'shop-1',
    service_name: 'Premium Wash',
    service_description: catalog.serialized,
    price: 300,
    estimated_duration_minutes: 40,
  };

  const resolvedSmall = resolveServicePricingAndDuration(service, 'Small');
  assert.equal(resolvedSmall.resolved_size, 'Small');
  assert.equal(resolvedSmall.price, 250);
  assert.equal(resolvedSmall.estimated_duration_minutes, 25);

  const resolvedBig = resolveServicePricingAndDuration(service, 'Big');
  assert.equal(resolvedBig.resolved_size, 'Big');
  assert.equal(resolvedBig.price, 400);
  assert.equal(resolvedBig.estimated_duration_minutes, 60);

  const resolvedInferred = resolveServicePricingAndDuration(service, undefined, 'Large SUV');
  assert.equal(resolvedInferred.resolved_size, 'Big');
  assert.equal(resolvedInferred.price, 400);
  assert.equal(resolvedInferred.estimated_duration_minutes, 60);
});


test('owner add-ons preserve package links and vehicle tiers through catalog serialization', () => {
  const catalog = serializeServiceCatalog({
    service_kind: 'addon',
    compatible_service_ids: ['basic-wash', ' basic-wash '],
    tiers: {
      small: { price: 80, duration_minutes: 10, enabled: true },
      medium: { price: 100, duration_minutes: 15, enabled: true },
      big: { price: 140, duration_minutes: 20, enabled: false },
    },
  });
  const row = { service_name: 'Waxing', service_description: catalog.serialized };
  const addon = parseServiceCatalog(row);

  assert.equal(addon.service_kind, 'addon');
  assert.deepEqual(addon.compatible_service_ids, ['basic-wash']);
  assert.deepEqual(addon.inclusions, []);
  assert.equal(isCompatibleAddon(addon, 'basic-wash', 'Medium'), true);
  assert.equal(isCompatibleAddon(addon, 'wash-and-wax', 'Medium'), false);
  assert.equal(isCompatibleAddon(addon, 'basic-wash', 'Big'), false);
  const pricing = resolveServicePricingAndDuration(row, 'Medium');
  assert.equal(pricing.price, 100);
  assert.equal(pricing.duration_minutes, 15);
});
