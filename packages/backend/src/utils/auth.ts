import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

const _raw_jwt = process.env.JWT_SECRET;
const _raw_refresh = process.env.REFRESH_SECRET;

if (!_raw_jwt || !_raw_refresh) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET or REFRESH_SECRET not set in environment!');
  }
}

const JWT_SECRET = _raw_jwt || 'dev-only-insecure-secret';
const REFRESH_SECRET = _raw_refresh || 'dev-only-insecure-refresh';
const JWT_EXPIRY = '7d';
const REFRESH_EXPIRY = '30d';

/**
 * Hash a password using bcrypt
 */
export async function hashPassword(password: string): Promise<string> {
  const saltRounds = 10;
  return bcrypt.hash(password, saltRounds);
}

/**
 * Verify a password against a hash
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * Generate a JWT token (short-lived, 7 days)
 */
export function generateToken(payload: Record<string, any>): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRY });
}

/**
 * Verify and decode a JWT token
 */
export function verifyToken(token: string): Record<string, any> | null {
  try {
    return jwt.verify(token, JWT_SECRET) as Record<string, any>;
  } catch (error) {
    return null;
  }
}

/**
 * Generate a refresh token (30 days)
 */
export function generateRefreshToken(payload: Record<string, any>): string {
  return jwt.sign(payload, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRY });
}

/**
 * Verify and decode a refresh token
 */
export function verifyRefreshToken(token: string): Record<string, any> | null {
  try {
    return jwt.verify(token, REFRESH_SECRET) as Record<string, any>;
  } catch (error) {
    return null;
  }
}

/**
 * Validate email format
 */
export function validateEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) && email.length <= 254;
}

/**
 * Validate password strength
 * Requirements: Min 8 chars, 1 uppercase, 1 number
 */
export function validatePassword(password: string): { valid: boolean; error?: string } {
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one uppercase letter' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one number' };
  }
  return { valid: true };
}

/**
 * Generate email verification token (random 6-digit OTP code)
 */
export function generateVerificationToken(_email: string): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Generate 6-digit numeric OTP code
 */
export function generateOtpCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Verify email verification token
 */
export function verifyVerificationToken(token: string): { email: string } | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (decoded.type === 'email_verification') {
      return { email: decoded.email };
    }
    return null;
  } catch (error) {
    return null;
  }
}

export type PasswordResetClaims = {
  email: string;
  userId?: string;
  pwdFp?: string;
};

/** Short fingerprint so a used reset JWT dies after the password changes. */
export function passwordHashFingerprint(hash: string | null | undefined): string {
  const value = String(hash || '');
  if (value.length <= 12) return value;
  return value.slice(-12);
}

/**
 * Generate password reset token
 */
export function generateResetToken(
  email: string,
  extra: { userId?: string; pwdFp?: string } = {},
): string {
  return jwt.sign(
    {
      email,
      type: 'password_reset',
      timestamp: Date.now(),
      ...(extra.userId ? { userId: extra.userId } : {}),
      ...(extra.pwdFp ? { pwdFp: extra.pwdFp } : {}),
    },
    JWT_SECRET,
    { expiresIn: '1h' },
  );
}

/**
 * Verify password reset token
 */
export function verifyResetToken(token: string): PasswordResetClaims | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (decoded.type === 'password_reset' && typeof decoded.email === 'string') {
      return {
        email: decoded.email,
        userId: typeof decoded.userId === 'string' ? decoded.userId : undefined,
        pwdFp: typeof decoded.pwdFp === 'string' ? decoded.pwdFp : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}
