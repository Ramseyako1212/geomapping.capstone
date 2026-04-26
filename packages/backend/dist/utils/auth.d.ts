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
 * Generate email verification token (as random string, not JWT)
 * This can be stored and verified against database
 */
export declare function generateVerificationToken(email: string): string;
/**
 * Verify email verification token
 */
export declare function verifyVerificationToken(token: string): {
    email: string;
} | null;
/**
 * Generate password reset token
 */
export declare function generateResetToken(email: string): string;
/**
 * Verify password reset token
 */
export declare function verifyResetToken(token: string): {
    email: string;
} | null;
