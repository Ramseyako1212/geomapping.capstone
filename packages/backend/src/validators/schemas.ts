import { z } from 'zod';

// Shared regex patterns
export const phoneRegex = /^\+639\d{9}$/;
export const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
export const nameRegex = /^[a-zA-Z\s\-']+$/;

// ── Profile Schemas ──

export const CustomerProfileSchema = z.object({
  full_name: z.string().min(2, 'Name must be at least 2 characters').regex(nameRegex, 'Name contains invalid characters').trim(),
  contact_number: z.string().regex(phoneRegex, 'Phone number must follow the format +639XXXXXXXXX').optional().nullable(),
  phone: z.string().regex(phoneRegex, 'Phone number must follow the format +639XXXXXXXXX').optional().nullable(),
});

export const OwnerProfileSchema = z.object({
  full_name: z.string().min(2, 'Name must be at least 2 characters').regex(nameRegex, 'Name contains invalid characters').trim(),
  contact_number: z.string().regex(phoneRegex, 'Phone number must follow the format +639XXXXXXXXX').optional().nullable(),
  phone: z.string().regex(phoneRegex, 'Phone number must follow the format +639XXXXXXXXX').optional().nullable(),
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
});

// ── Shop Schemas ──

export const ShopRegistrationSchema = z.object({
  shop_name: z.string().min(3, 'Shop name must be at least 3 characters').trim(),
  shop_address: z.string().min(5, 'Address is too short').trim(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  contact_number: z.string().regex(phoneRegex, 'Phone number must follow the format +639XXXXXXXXX').optional(),
  phone: z.string().regex(phoneRegex, 'Phone number must follow the format +639XXXXXXXXX').optional(),
  queue_capacity: z.preprocess((val) => Number(val), z.number().int().positive('Queue capacity must be a positive whole number').optional()),
  business_permit_url: z.string().url('Must be a valid URL'),
  personal_id_type: z.string().optional(),
  personal_id_front_url: z.string().url('Must be a valid URL'),
  personal_id_back_url: z.string().url('Must be a valid URL'),
  shop_photo_url: z.string().url('Must be a valid URL').optional(),
}).refine(data => data.contact_number || data.phone, {
  message: "Contact number is required and must follow the format +639XXXXXXXXX",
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
  vehicle_type: z.string().optional().nullable(),
  plate_number: z.string().optional().nullable(),
  scheduled_datetime: z.string()
    .refine((s) => !isNaN(Date.parse(s)), { message: "Invalid date format, expected ISO 8601" })
    .refine((s) => new Date(s) > new Date(), { message: "Scheduled date must be in the future" }),
  payment_method: z.enum(['cash', 'points']).optional().default('cash'),
});
