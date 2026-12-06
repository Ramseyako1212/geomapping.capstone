import { z } from 'zod';
import { normalizePhilippinePhone, phoneRegex } from '../utils/phone';

export { phoneRegex };

const phoneFieldMessage =
  'Phone must be a 10-digit Philippine mobile (9XXXXXXXXX)';

function preprocessPhone(val: unknown): unknown {
  if (val === undefined || val === null || val === '') return val;
  return normalizePhilippinePhone(String(val)) ?? val;
}

const zPhoneOptionalNullable = z.preprocess(
  preprocessPhone,
  z.string().regex(phoneRegex, phoneFieldMessage).optional().nullable()
);

const zPhoneOptional = z.preprocess(
  preprocessPhone,
  z.string().regex(phoneRegex, phoneFieldMessage).optional()
);
export const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
export const nameRegex = /^[a-zA-Z\s\-']+$/;

// ── Profile Schemas ──

export const CustomerProfileSchema = z.object({
  full_name: z.string().min(2, 'Name must be at least 2 characters').regex(nameRegex, 'Name contains invalid characters').trim(),
  contact_number: zPhoneOptionalNullable,
  phone: zPhoneOptionalNullable,
});

export const OwnerProfileSchema = z.object({
  full_name: z.string().min(2, 'Name must be at least 2 characters').regex(nameRegex, 'Name contains invalid characters').trim(),
  contact_number: zPhoneOptionalNullable,
  phone: zPhoneOptionalNullable,
});

// ── Authentication Schemas ──

export const RegisterEmailSchema = z.object({
  email: z.string().email('Invalid email address').trim().toLowerCase(),
  password: z.string().regex(passwordRegex, 'Password must be at least 8 characters, including a number, an uppercase letter, and a special character'),
  full_name: z.string().min(2, 'Name must be at least 2 characters').regex(nameRegex, 'Name contains invalid characters').trim(),
});

export const LoginEmailSchema = z.object({
  email: z.string().email('Invalid email address').trim().toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  /** Optional: customer, owner, or admin. Customer and owner can switch on the same email. */
  role: z.enum(['customer', 'owner', 'admin']).optional(),
});

// ── Shop Schemas ──

export const ShopRegistrationSchema = z.object({
  shop_name: z.string().min(3, 'Shop name must be at least 3 characters').trim(),
  shop_address: z.string().min(5, 'Address is too short').trim(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  contact_number: zPhoneOptional,
  phone: zPhoneOptional,
  queue_capacity: z.preprocess((val) => Number(val), z.number().int().positive('Queue capacity must be a positive whole number').optional()),
  business_permit_url: z.string().url('Must be a valid URL'),
  personal_id_type: z.string().optional(),
  personal_id_front_url: z.string().url('Must be a valid URL'),
  personal_id_back_url: z.string().url('Must be a valid URL'),
  shop_photo_url: z.string().url('Must be a valid URL').optional(),
}).refine(data => data.contact_number || data.phone, {
  message: 'Contact number is required (10-digit mobile: 9XXXXXXXXX)',
  path: ["contact_number"],
});

export const UpdateShopLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

// ── Booking/Transaction Schemas ──

export const PlatePreprocess = z.preprocess(
  (val) => {
    if (typeof val !== 'string') return val;
    const clean = val.trim().toUpperCase().replace(/\s+/g, ' ');
    // Standard: ABC1234 or ABC123 -> ABC 1234 / ABC 123
    const m1 = clean.match(/^([A-Z]{3})([0-9]{3,4})$/);
    if (m1) return `${m1[1]} ${m1[2]}`;
    // Motorcycle / 6-char reverse: 123ABC -> 123 ABC
    const m2 = clean.match(/^([0-9]{3})([A-Z]{2,3})$/);
    if (m2) return `${m2[1]} ${m2[2]}`;
    // Motorcycle modern: AB12345 -> AB 12345
    const m3 = clean.match(/^([A-Z]{2})([0-9]{4,5})$/);
    if (m3) return `${m3[1]} ${m3[2]}`;
    return clean;
  },
  z.string()
    .min(3, 'Plate number is required')
    .max(15, 'Plate number is too long')
    .refine(
      (val) => {
        const alnum = val.replace(/[^A-Za-z0-9]/g, '');
        return alnum.length >= 3 && alnum.length <= 12;
      },
      { message: 'Plate number must be between 3 and 12 characters (e.g. ABC 1234 or MV file)' }
    )
);

export const BayIdPreprocess = z.preprocess(
  (val) => (!val || val === '' || val === 'null' ? null : typeof val === 'string' ? val.trim() : val),
  z.string().optional().nullable()
);

export const SavedVehicleSchema = z.object({
  id: z.string().optional(),
  nickname: z.string().max(60).optional().nullable(),
  vehicle_name: z.string().max(60).optional().nullable(),
  plate_number: PlatePreprocess,
  vehicle_type: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string().min(2, 'Vehicle type is required (e.g. Sedan, SUV)').max(40, 'Vehicle type is too long')
  ),
  vehicle_size: z.enum(['Small', 'Medium', 'Big', 'small', 'medium', 'big']),
  vehicle_model: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string().min(2, 'Vehicle model is required (e.g. Toyota Vios)').max(60, 'Vehicle model is too long')
  ),
  vehicle_color: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string().min(2, 'Vehicle color is required').max(40, 'Vehicle color is too long')
  ),
});

export const BookingVehicleItemSchema = z.object({
  id: z.string().optional().nullable(),
  nickname: z.string().max(60).optional().nullable(),
  vehicle_name: z.string().max(60).optional().nullable(),
  plate_number: PlatePreprocess,
  vehicle_type: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string().min(2, 'Vehicle type is required (e.g. Sedan, SUV)').max(40, 'Vehicle type is too long')
  ),
  vehicle_size: z.enum(['Small', 'Medium', 'Big', 'small', 'medium', 'big']),
  vehicle_model: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string().min(2, 'Vehicle model is required (e.g. Toyota Vios)').max(60, 'Vehicle model is too long')
  ),
  vehicle_color: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string().min(2, 'Vehicle color is required').max(40, 'Vehicle color is too long')
  ),
  main_service_id: z.string().min(1).optional(),
  service_ids: z.array(z.string().min(1)).min(1, 'At least one service is required for each vehicle'),
  bay_id: BayIdPreprocess,
});

export const BookingSchema = z.object({
  shop_id: z.string().uuid(),
  // For backwards compatibility, service_id and single-vehicle fields are optional if `vehicles` is provided
  service_id: z.string().min(1).optional().nullable(),
  service_ids: z.array(z.string().min(1)).optional().nullable(),
  vehicles: z.array(BookingVehicleItemSchema).min(1).optional(),
  vehicle_type: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string().min(2, 'Vehicle type is required (e.g. Sedan, SUV)').max(40, 'Vehicle type is too long')
  ).optional(),
  plate_number: PlatePreprocess.optional(),
  vehicle_model: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string().min(2, 'Vehicle model is required (e.g. Toyota Vios)').max(60, 'Vehicle model is too long')
  ).optional(),
  vehicle_color: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string().min(2, 'Vehicle color is required').max(40, 'Vehicle color is too long')
  ).optional(),
  scheduled_datetime: z.string()
    .refine((s) => !isNaN(Date.parse(s)), { message: "Invalid date format, expected ISO 8601" })
    .refine((s) => new Date(s).getTime() > Date.now() - 30 * 60 * 1000, { message: "Scheduled time must be in the future (or current time slot)" }),
  payment_method: z.enum(['cash', 'points']).optional().default('cash'),
  // Customer-locked partial-discount redemption (10 pts = 1%, max 100 pts = 10%).
  points_to_redeem: z.preprocess(
    (val) => (val === undefined || val === null || val === '' ? 0 : Number(val)),
    z.number()
      .int('points_to_redeem must be a whole number')
      .min(0, 'points_to_redeem cannot be negative')
      .max(100, 'points_to_redeem cannot exceed 100')
      .refine((n) => n % 10 === 0, { message: 'points_to_redeem must be a multiple of 10' })
  ).optional().default(0),
  bay_id: BayIdPreprocess,
  vehicle_size: z.enum(['Small', 'Medium', 'Big', 'small', 'medium', 'big']).optional().nullable(),
  notes: z.string().optional().nullable(),
  policy_accepted: z.boolean().optional(),
  policy_version: z.string().optional(),
}).refine(
  (data) => {
    if (data.vehicles && data.vehicles.length > 0) return true;
    return Boolean(data.service_id && data.vehicle_type && data.plate_number && data.vehicle_model && data.vehicle_color);
  },
  { message: 'Either vehicles array or single-vehicle details with service_id are required' }
).superRefine((data, ctx) => {
  if (!data.vehicles || data.vehicles.length <= 1) return;
  const seenIds = new Set<string>();
  const seenPlates = new Set<string>();
  for (let i = 0; i < data.vehicles.length; i++) {
    const v = data.vehicles[i];
    const vehicleId = typeof v.id === 'string' ? v.id.trim() : '';
    if (vehicleId) {
      if (seenIds.has(vehicleId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['vehicles', i, 'id'],
          message: 'Each registered vehicle can only be selected once per booking',
        });
        return;
      }
      seenIds.add(vehicleId);
    }
    const normalizedPlate = String(v.plate_number || '').trim().toUpperCase().replace(/\s+/g, '');
    if (normalizedPlate) {
      if (seenPlates.has(normalizedPlate)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['vehicles', i, 'plate_number'],
          message: `Duplicate vehicle (${v.plate_number}) cannot be selected more than once in the same booking`,
        });
        return;
      }
      seenPlates.add(normalizedPlate);
    }
  }
});

export const RescheduleBookingSchema = z.object({
  scheduled_datetime: z.string()
    .refine((s) => !isNaN(Date.parse(s)), { message: 'Invalid date format, expected ISO 8601' })
    .refine((s) => new Date(s) > new Date(), { message: 'Scheduled date must be in the future' }),
  bay_id: BayIdPreprocess,
});

export const UpdateArrivalStatusSchema = z.object({
  arrival_status: z.enum(['on_the_way', 'arrived', 'running_late']),
  late_reason: z.string().max(120).optional().nullable(),
  late_comments: z.string().max(1000).optional().nullable(),
  estimated_arrival_time: z.string().max(100).optional().nullable(),
  contact_preference: z.string().max(100).optional().nullable(),
  person_contacted: z.string().max(120).optional().nullable(),
});

export const ApproveLatenessExceptionSchema = z.object({
  additional_minutes: z.preprocess(
    (val) => (val === undefined || val === null ? 15 : Number(val)),
    z.number().int().min(5).max(180)
  ).default(15),
  reason: z.string().min(2, 'Reason for exception is required').max(500),
});

// ── Feedback Schemas ──

export const AddShopGalleryPhotoSchema = z.object({
  photo_url: z.string().url('Must be a valid image URL'),
});

export const SubmitFeedbackSchema = z.object({
  service_record_id: z.string().min(1, 'service_record_id is required'),
  shop_id: z.string().uuid('Invalid shop_id'),
  emoji_rating: z.preprocess((val) => {
    if (val === undefined || val === null || val === '') return undefined;
    const raw = String(val).trim();
    const starMap: Record<string, string> = {
      '1': 'Very Poor',
      '2': 'Poor',
      '3': 'Neutral',
      '4': 'Good',
      '5': 'Excellent',
    };
    return starMap[raw] ?? raw;
  }, z.enum(['Very Poor', 'Poor', 'Neutral', 'Good', 'Excellent']).optional()),
  overall_rating: z.number().min(1).max(5).optional(),
  review_text: z.string().max(5000).optional().nullable(),
  category_ratings: z.record(z.string(), z.number().min(1).max(5)).optional(),
  specific_ratings: z.record(z.string(), z.number().min(1).max(5)).optional(),
  positive_tags: z.array(z.string()).optional(),
  issue_tags: z.array(z.string()).optional(),
  vehicle_id: z.string().optional().nullable(),
  vehicle_plate: z.string().optional().nullable(),
  appointment_id: z.string().optional().nullable(),
});

// ── Infrastructure map nodes (restrooms, peso vendo) ──

const mapLayerTypeSchema = z.enum([
  'public_restroom',
  'peso_vendo',
  'fuel_station',
  'atm',
  'convenience_store',
]);

export const InfrastructureNodeSchema = z.object({
  name: z.string().min(1, 'Name is required').max(120).trim(),
  layer_type: mapLayerTypeSchema,
  address: z.string().min(1, 'Address is required').max(300).trim(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  operating_hours: z.string().max(120).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  photo_url: z.string().url('Must be a valid image URL').optional().nullable(),
  photo_urls: z.array(z.string().url()).max(20).optional(),
  is_active: z.boolean().optional(),
  admin_user_id: z.string().uuid().optional(),
});

export const InfrastructureNodeUpdateSchema = InfrastructureNodeSchema.partial().extend({
  name: z.string().min(1).max(120).trim().optional(),
  layer_type: mapLayerTypeSchema.optional(),
  address: z.string().min(1).max(300).trim().optional(),
  operating_hours: z.string().max(120).optional().nullable(),
});

export const InfrastructurePhotoUploadSchema = z.object({
  image_data: z.string().min(32, 'Image data is required'),
  content_type: z
    .string()
    .regex(/^image\/(jpeg|jpg|png|webp|gif)$/i, 'Only JPEG, PNG, WebP, or GIF images are allowed'),
  layer_type: z.enum(['public_restroom', 'peso_vendo']),
});

export const OwnerDocumentUploadSchema = z
  .object({
    image_data: z.string().min(32, 'Image data is required'),
    content_type: z
      .string()
      .regex(/^image\/(jpeg|jpg|png|webp|gif)$/i, 'Only JPEG, PNG, WebP, or GIF images are allowed'),
    folder: z.enum(['business_permits', 'personal_ids', 'shop_photos', 'shop_gallery']),
    shop_id: z.string().uuid().optional(),
  })
  .refine((data) => data.folder !== 'shop_gallery' || !!data.shop_id, {
    message: 'shop_id is required for shop_gallery uploads',
    path: ['shop_id'],
  });

export const ProfilePhotoUploadSchema = z.object({
  image_data: z.string().min(32, 'Image data is required'),
  content_type: z
    .string()
    .regex(/^image\/(jpeg|jpg|png|webp|gif)$/i, 'Only JPEG, PNG, WebP, or GIF images are allowed'),
});
