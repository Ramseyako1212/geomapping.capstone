/**
 * Hash a password using bcrypt
 */
export declare function hashPassword(password: string): Promise<string>;
/**
 * Verify a password against a hash
 */
export declare function verifyPassword(password: string, hash: string): Promise<boolean>;
/**
 * Generate a JWT token (short-lived, 7 days)
 */
export declare function generateToken(payload: Record<string, any>): string;
/**
 * Verify and decode a JWT token
 */
export declare function verifyToken(token: string): Record<string, any> | null;
/**
 * Generate a refresh token (30 days)
 */
export declare function generateRefreshToken(payload: Record<string, any>): string;
/**
 * Verify and decode a refresh token
 */
export declare function verifyRefreshToken(token: string): Record<string, any> | null;
/**
 * Validate email format
 */
export declare function validateEmail(email: string): boolean;
/**
 * Validate password strength
 * Requirements: Min 8 chars, 1 uppercase, 1 number
 */
export declare function validatePassword(password: string): {
    valid: boolean;
    error?: string;
};
/**
 * Generate email verification token (random 6-digit OTP code)
 */
export declare function generateVerificationToken(_email: string): string;
/**
 * Generate 6-digit numeric OTP code
 */
export declare function generateOtpCode(): string;
/**
 * Verify email verification token
 */
export declare function verifyVerificationToken(token: string): {
    email: string;
} | null;
export type PasswordResetClaims = {
    email: string;
    userId?: string;
    pwdFp?: string;
};
/** Short fingerprint so a used reset JWT dies after the password changes. */
export declare function passwordHashFingerprint(hash: string | null | undefined): string;
/**
 * Generate password reset token
 */
export declare function generateResetToken(email: string, extra?: {
    userId?: string;
    pwdFp?: string;
}): string;
/**
 * Verify password reset token
 */
export declare function verifyResetToken(token: string): PasswordResetClaims | null;
