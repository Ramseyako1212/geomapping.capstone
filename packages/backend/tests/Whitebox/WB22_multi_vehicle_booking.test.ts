import { BookingSchema, SavedVehicleSchema } from '../../src/validators/schemas';
import {
  parseCustomerVehicles,
  serializeCustomerVehicles,
  SavedVehicleRecord,
} from '../../src/routes/customers';
import { enrichAppointmentWithMultiServices } from '../../src/routes/bookings';
import { getBookedServiceDuration, resolveServicePricingAndDuration } from '../../src/utils/service-catalog';
import { getBookingHoursError, parseShopLocalDateTime } from '../../src/utils/shop-hours';

describe('WB22 Multi-Vehicle and Multi-Service Booking', () => {
  test('WB22-1: Saved vehicle parsing and serialization preserves customer vehicles and address text', () => {
    const initialText = '123 Lacson Street, Bacolod City';
    const vehicles: SavedVehicleRecord[] = [
      {
        id: 'veh-1',
        nickname: 'My Daily Sedan',
        plate_number: 'ABC 1234',
        vehicle_type: 'Sedan',
        vehicle_size: 'Medium',
        vehicle_model: 'Toyota Vios',
        vehicle_color: 'White',
      },
      {
        id: 'veh-2',
        nickname: 'Family SUV',
        plate_number: 'XYZ 9876',
        vehicle_type: 'SUV',
        vehicle_size: 'Big',
        vehicle_model: 'Mitsubishi Montero',
        vehicle_color: 'Black',
      },
    ];

    const serialized = serializeCustomerVehicles(initialText, vehicles);
    expect(typeof serialized).toBe('string');

    const parsed = parseCustomerVehicles(serialized);
    expect(parsed.text).toBe(initialText);
    expect(parsed.vehicles).toHaveLength(2);
    expect(parsed.vehicles[0].plate_number).toBe('ABC 1234');
    expect(parsed.vehicles[0].vehicle_size).toBe('Medium');
    expect(parsed.vehicles[1].plate_number).toBe('XYZ 9876');
    expect(parsed.vehicles[1].vehicle_size).toBe('Big');
  });

  test('WB22-2: SavedVehicleSchema validates vehicle size and plate formatting', () => {
    const valid = SavedVehicleSchema.safeParse({
      nickname: 'Work Truck',
      plate_number: 'abc1234',
      vehicle_type: 'Pickup',
      vehicle_size: 'Big',
      vehicle_model: 'Toyota Hilux',
      vehicle_color: 'Silver',
    });

    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.plate_number).toBe('ABC 1234');
      expect(valid.data.vehicle_size).toBe('Big');
    }

    const invalid = SavedVehicleSchema.safeParse({
      plate_number: '12',
      vehicle_type: '',
      vehicle_size: 'InvalidSize',
    });
    expect(invalid.success).toBe(false);
  });

  test('WB22-3: BookingSchema accepts multi-vehicle payload with distinct services per car', () => {
    const futureDate = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const service1 = '11111111-1111-4111-8111-111111111111';
    const service2 = '22222222-2222-4222-8222-222222222222';
    const shopId = '33333333-3333-4333-8333-333333333333';

    const payload = {
      shop_id: shopId,
      scheduled_datetime: futureDate,
      vehicles: [
        {
          nickname: 'Car 1',
          plate_number: 'ABC 1234',
          vehicle_type: 'Sedan',
          vehicle_size: 'Medium',
          vehicle_model: 'Toyota Vios',
          vehicle_color: 'Red',
          main_service_id: service1,
          service_ids: [service1, service2],
        },
        {
          nickname: 'Car 2',
          plate_number: 'XYZ 9876',
          vehicle_type: 'SUV',
          vehicle_size: 'Big',
          vehicle_model: 'Ford Everest',
          vehicle_color: 'Black',
          service_ids: [service1],
        },
      ],
    };

    const result = BookingSchema.safeParse(payload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.vehicles).toHaveLength(2);
      expect(result.data.vehicles![0].service_ids).toEqual([service1, service2]);
      expect(result.data.vehicles![1].service_ids).toEqual([service1]);
    }
    expect(BookingSchema.parse(payload).vehicles?.[0].main_service_id).toBe(service1);
  });

  test('WB22-4: BookingSchema maintains backward compatibility for single-car legacy booking', () => {
    const futureDate = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const service1 = '11111111-1111-4111-8111-111111111111';
    const shopId = '33333333-3333-4333-8333-333333333333';

    const legacyPayload = {
      shop_id: shopId,
      service_id: service1,
      scheduled_datetime: futureDate,
      vehicle_type: 'Sedan',
      vehicle_size: 'Small',
      vehicle_model: 'Honda Brio',
      vehicle_color: 'Yellow',
      plate_number: 'NDB 2049',
    };

    const result = BookingSchema.safeParse(legacyPayload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.plate_number).toBe('NDB 2049');
      expect(result.data.vehicle_model).toBe('Honda Brio');
    }
  });

  test('WB22-5: Dynamic price and duration calculation scales across vehicle sizes and services', () => {
    const mockServiceA = {
      service_id: 'svc-a',
      service_name: 'Basic Wash',
      price: 200,
      estimated_duration_minutes: 30,
      service_description: JSON.stringify({
        tiers: {
          Small: { price: 180, duration_minutes: 25 },
          Medium: { price: 200, duration_minutes: 30 },
          Big: { price: 250, duration_minutes: 40 },
        },
      }),
    };

    const mockServiceB = {
      service_id: 'svc-b',
      service_name: 'Interior Detailing',
      price: 500,
      estimated_duration_minutes: 45,
      service_description: JSON.stringify({
        tiers: {
          Small: { price: 450, duration_minutes: 40 },
          Medium: { price: 500, duration_minutes: 45 },
          Big: { price: 650, duration_minutes: 60 },
        },
      }),
    };

    // Car 1: Small hatchback with both Service A and B
    const car1SvcA = resolveServicePricingAndDuration(mockServiceA, 'Small', 'Hatchback', 'Wigo');
    const car1SvcB = resolveServicePricingAndDuration(mockServiceB, 'Small', 'Hatchback', 'Wigo');
    const car1Subtotal = car1SvcA.price + car1SvcB.price;
    const car1Duration = car1SvcA.duration_minutes + car1SvcB.duration_minutes;

    expect(car1SvcA.price).toBe(180);
    expect(car1SvcB.price).toBe(450);
    expect(car1Subtotal).toBe(630);
    expect(car1Duration).toBe(65);

    // Car 2: Big SUV with Service A only
    const car2SvcA = resolveServicePricingAndDuration(mockServiceA, 'Big', 'SUV', 'Fortuner');
    expect(car2SvcA.price).toBe(250);
    expect(car2SvcA.duration_minutes).toBe(40);

    const grandTotal = car1Subtotal + car2SvcA.price;
    expect(grandTotal).toBe(880);
  });

  test('WB22-6: enrichAppointmentWithMultiServices extracts group id, size, and services array from notes', () => {
    const servicesJson = JSON.stringify([
      { service_id: 's1', service_name: 'Basic Wash', price: 200, duration_minutes: 30 },
      { service_id: 's2', service_name: 'Engine Wash', price: 300, duration_minutes: 25 },
    ]);
    const mockNotes = `[Group: a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d] [Vehicle: 1/2] [Size: Medium] [VehicleTotal: 500] [Services: ${servicesJson}] (Booked for Saturday at 10:00 AM)`;

    const appt = {
      appointment_id: 'appt-123',
      notes: mockNotes,
    };

    const enriched = enrichAppointmentWithMultiServices(appt);
    expect(enriched.group_booking_id).toBe('a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d');
    expect(enriched.vehicle_size).toBe('Medium');
    expect(enriched.services_list).toHaveLength(2);
    expect(enriched.services_list[0].service_name).toBe('Basic Wash');
    expect(enriched.services_list[1].service_name).toBe('Engine Wash');
    expect(enriched.multi_service_total_price).toBe(500);
  });

  test('WB22-7: BookingSchema prevents duplicate vehicle IDs or plates in one booking, but allows same model with distinct IDs', () => {
    const futureDate = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const service1 = '11111111-1111-4111-8111-111111111111';
    const shopId = '33333333-3333-4333-8333-333333333333';

    // Duplicate registered vehicle ID -> rejected
    const dupIdPayload = {
      shop_id: shopId,
      scheduled_datetime: futureDate,
      vehicles: [
        {
          id: 'veh_1001',
          plate_number: 'ABC 1234',
          vehicle_type: 'Sedan',
          vehicle_size: 'Medium',
          vehicle_model: 'Toyota Vios',
          vehicle_color: 'White',
          service_ids: [service1],
        },
        {
          id: 'veh_1001',
          plate_number: 'XYZ 5678',
          vehicle_type: 'Sedan',
          vehicle_size: 'Medium',
          vehicle_model: 'Toyota Vios',
          vehicle_color: 'White',
          service_ids: [service1],
        },
      ],
    };
    expect(BookingSchema.safeParse(dupIdPayload).success).toBe(false);

    // Duplicate plate number (ignoring spacing/case) -> rejected
    const dupPlatePayload = {
      shop_id: shopId,
      scheduled_datetime: futureDate,
      vehicles: [
        {
          id: 'veh_1001',
          plate_number: 'ABC 1234',
          vehicle_type: 'Sedan',
          vehicle_size: 'Medium',
          vehicle_model: 'Toyota Vios',
          vehicle_color: 'White',
          service_ids: [service1],
        },
        {
          plate_number: 'abc1234',
          vehicle_type: 'Sedan',
          vehicle_size: 'Medium',
          vehicle_model: 'Toyota Vios',
          vehicle_color: 'White',
          service_ids: [service1],
        },
      ],
    };
    expect(BookingSchema.safeParse(dupPlatePayload).success).toBe(false);

    // Two distinct Toyota Vios vehicles with different unique IDs and plates -> allowed
    const distinctSameModelPayload = {
      shop_id: shopId,
      scheduled_datetime: futureDate,
      vehicles: [
        {
          id: 'veh_1001',
          plate_number: 'ABC 1234',
          vehicle_type: 'Sedan',
          vehicle_size: 'Medium',
          vehicle_model: 'Toyota Vios',
          vehicle_color: 'White',
          service_ids: [service1],
        },
        {
          id: 'veh_1002',
          plate_number: 'XYZ 5678',
          vehicle_type: 'Sedan',
          vehicle_size: 'Medium',
          vehicle_model: 'Toyota Vios',
          vehicle_color: 'White',
          service_ids: [service1],
        },
      ],
    };
    expect(BookingSchema.safeParse(distinctSameModelPayload).success).toBe(true);
  });
});


test('saved add-on duration is included in bay occupancy and rescheduling', () => {
  const services = [
    { service_name: 'Basic Wash', duration_minutes: 30 },
    { service_name: 'Waxing [optional]', duration_minutes: 15 },
  ];
  const notes = '[Services: ' + JSON.stringify(services) + '] [ArrivalStatus: pending]';

  expect(getBookedServiceDuration(notes, 30)).toBe(45);
  expect(getBookedServiceDuration('Legacy booking', 30)).toBe(30);
  expect(enrichAppointmentWithMultiServices({ notes }).services_list).toEqual(services);
});


test('completed service and add-on duration must fit before shop closing', () => {
  const hours = { opening_time: '08:00:00', closing_time: '18:00:00' };
  const startsAt = parseShopLocalDateTime('2026-12-07T17:00:00');
  expect(getBookingHoursError(startsAt, 46, hours)).toBeNull();
  expect(getBookingHoursError(startsAt, 60, hours)).toBeNull();
  expect(getBookingHoursError(startsAt, 71, hours)).toContain('finish after');
  expect(getBookingHoursError(startsAt, 71, null)).toContain('finish after');
  expect(getBookingHoursError(startsAt, 46, { ...hours, is_closed: true })).toContain('closed');
  const atClosing = parseShopLocalDateTime('2026-12-07T10:00:00Z');
  expect(getBookingHoursError(atClosing, 15, hours)).toContain('only open');
});
