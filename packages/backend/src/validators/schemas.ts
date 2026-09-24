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
  /** Optional: customer | owner | admin. Customer and owner can switch on the same email. */}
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

export const BookingSchema = z.object({
  shop_id: z.string().uuid(),
  service_id: z.string().uuid(),
  // Vehicle info is REQUIRED so the owner can identify the car at the wash
  // bay. Trim and enforce sane minimum lengths.
  vehicle_type: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string()
      .min(2, 'Vehicle type is required (e.g. Sedan, SUV)')
      .max(40, 'Vehicle type is too long')
  ),
  plate_number: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim().toUpperCase() : val),
    z.string()
      .min(3, 'Plate number is required')
      .max(15, 'Plate number is too long')
  ),
  vehicle_model: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string()
      .min(2, 'Vehicle model is required (e.g. Toyota Vios)')
      .max(60, 'Vehicle model is too long')
  ),
  vehicle_color: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.string()
      .min(2, 'Vehicle color is required')
      .max(40, 'Vehicle color is too long')
  ),
  scheduled_datetime: z.string()
    .refine((s) => !isNaN(Date.parse(s)), { message: "Invalid date format, expected ISO 8601" })
    .refine((s) => new Date(s) > new Date(), { message: "Scheduled date must be in the future" }),
  payment_method: z.enum(['cash', 'points']).optional().default('cash'),
  // Customer-locked partial-discount redemption (10 pts = 1%, max 100 pts = 10%).
  // Must be a non-negative multiple of 10 ≤ 100. Server still enforces the
  // balance check (must be ≤ rewards.current_balance for the customer).
  points_to_redeem: z.preprocess(
    (val) => (val === undefined || val === null || val === '' ? 0 : Number(val)),
    z.number()
      .int('points_to_redeem must be a whole number')
      .min(0, 'points_to_redeem cannot be negative')
      .max(100, 'points_to_redeem cannot exceed 100')
      .refine((n) => n % 10 === 0, { message: 'points_to_redeem must be a multiple of 10' })
  ).optional().default(0),
  bay_id: z.string().uuid().optional().nullable(),
});

export const RescheduleBookingSchema = z.object({
  scheduled_datetime: z.string()
    .refine((s) => !isNaN(Date.parse(s)), { message: 'Invalid date format, expected ISO 8601' })
    .refine((s) => new Date(s) > new Date(), { message: 'Scheduled date must be in the future' }),
  bay_id: z.string().uuid().optional().nullable(),
});

// ── Feedback Schemas ──

export const AddShopGalleryPhotoSchema = z.object({
  photo_url: z.string().url('Must be a valid image URL'),
});

export const SubmitFeedbackSchema = z.object({
  service_record_id: z.string().min(1, 'service_record_id is required'),
  shop_id: z.string().uuid('Invalid shop_id'),
  emoji_rating: z.enum(['Very Poor', 'Poor', 'Neutral', 'Good', 'Excellent']),
  review_text: z.string().max(2000).optional().nullable(),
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
