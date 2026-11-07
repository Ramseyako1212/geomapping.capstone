import {
  getRecommendedShops,
  getGlobalServiceCatalog,
} from '../../src/utils/shop-recommendations';
import {
  resolveServicePricingAndDuration,
  inferVehicleSize,
} from '../../src/utils/service-catalog';

describe('WB23 Smart Service Recommendations and Car Wash Matching', () => {
  describe('WB23-1: Vehicle Size Inference and Compatibility', () => {
    it('infers Small for compact hatchbacks and motorcycles', () => {
      expect(inferVehicleSize('Hatchback', 'Toyota Wigo')).toBe('Small');
      expect(inferVehicleSize('Sedan', 'Mitsubishi Mirage')).toBe('Small');
      expect(inferVehicleSize('Motorcycle', 'Yamaha NMAX')).toBe('Small');
    });

    it('infers Big for pickups, large SUVs, and passenger vans', () => {
      expect(inferVehicleSize('SUV', 'Toyota Fortuner')).toBe('Big');
      expect(inferVehicleSize('Pickup', 'Ford Ranger')).toBe('Big');
      expect(inferVehicleSize('Van', 'Toyota Hiace')).toBe('Big');
    });

    it('infers Medium for standard passenger sedans and crossovers', () => {
      expect(inferVehicleSize('Sedan', 'Toyota Vios')).toBe('Medium');
      expect(inferVehicleSize('Crossover', 'Honda HR-V')).toBe('Medium');
    });
  });

  describe('WB23-2: Global Service Catalog and Guidance', () => {
    it('fetches global catalog with vehicle size guidance for Small, Medium, and Big', async () => {
      const result = await getGlobalServiceCatalog();
      expect(result.success).toBe(true);
      expect(result.vehicle_size_guidance).toBeDefined();
      expect(result.vehicle_size_guidance.Small.examples.length).toBeGreaterThan(0);
      expect(result.vehicle_size_guidance.Medium.examples.length).toBeGreaterThan(0);
      expect(result.vehicle_size_guidance.Big.examples.length).toBeGreaterThan(0);
      expect(Array.isArray(result.services)).toBe(true);
    });
  });

  describe('WB23-3: Option A (Vehicle First) Recommendations', () => {
    it('generates ranked shop recommendations based on vehicle size and desired services', async () => {
      const res = await getRecommendedShops({
        user_lat: 10.7202,
        user_lng: 122.5621,
        vehicles: [
          {
            vehicle_size: 'Small',
            vehicle_type: 'Hatchback',
            vehicle_model: 'Wigo',
            service_names: ['Basic Wash'],
          },
          {
            vehicle_size: 'Big',
            vehicle_type: 'Pickup',
            vehicle_model: 'Hilux',
            service_names: ['Premium Wash'],
          },
        ],
      });

      expect(res.success).toBe(true);
      expect(res.summary.requested_vehicles_count).toBe(2);
      expect(Array.isArray(res.recommended_shops)).toBe(true);

      if (res.recommended_shops.length > 0) {
        const topShop = res.recommended_shops[0];
        expect(topShop.shop_id).toBeDefined();
        expect(topShop.total_price).toBeGreaterThan(0);
        expect(topShop.subtotal_per_vehicle.length).toBe(2);
        expect(topShop.subtotal_per_vehicle[0].vehicle_size).toBe('Small');
        expect(topShop.subtotal_per_vehicle[1].vehicle_size).toBe('Big');
        expect(topShop.estimated_duration_minutes).toBeGreaterThan(0);
        expect(topShop.badges.length).toBeGreaterThan(0);
        expect(topShop.recommendation_reasons.length).toBeGreaterThan(0);
      }
    });
  });

  describe('WB23-4: Option B (Service First) Recommendations and Match Status', () => {
    it('accurately identifies full vs partial match for requested services across shops', async () => {
      const res = await getRecommendedShops({
        desired_services: ['Basic Wash'],
      });

      expect(res.success).toBe(true);
      if (res.recommended_shops.length > 0) {
        res.recommended_shops.forEach((shop) => {
          expect(['full_match', 'partial_match', 'no_match']).toContain(shop.match_status);
          expect(shop.match_percentage).toBeGreaterThanOrEqual(0);
          expect(shop.match_percentage).toBeLessThanOrEqual(100);
        });
      }
    });
  });

  describe('WB23-5: Dynamic Multi-Car Workload & Bay Capacity', () => {
    it('accurately resolves different prices and durations for Small vs Big vehicles', () => {
      const sampleService = {
        service_id: 'svc-test-1',
        service_name: 'Standard Wash',
        service_description: JSON.stringify({
          description: 'Standard car wash',
          inclusions: ['Exterior wash', 'Tire shine'],
          tiers: {
            small: { price: 150, duration_minutes: 25, enabled: true },
            medium: { price: 200, duration_minutes: 35, enabled: true },
            big: { price: 300, duration_minutes: 50, enabled: true },
          },
        }),
      };

      const small = resolveServicePricingAndDuration(sampleService, 'Small');
      const big = resolveServicePricingAndDuration(sampleService, 'Big');

      expect(small.price).toBe(150);
      expect(small.duration_minutes).toBe(25);
      expect(big.price).toBe(300);
      expect(big.duration_minutes).toBe(50);
    });
  });
});
